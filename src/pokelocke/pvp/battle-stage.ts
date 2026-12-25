/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Battle } from "#app/battle";
import { getGameMode } from "#app/game-mode";
import { globalScene } from "#app/global-scene";
import { CommonBattleAnim, initMoveAnim, loadMoveAnimAssets, MoveAnim, MoveChargeAnim } from "#data/battle-anims";
import { getPokeballAtlasKey, getPokeballTintColor } from "#data/pokeball";
import { Status } from "#data/status-effect";
import { Terrain, TerrainType } from "#data/terrain";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { GameModes } from "#enums/game-modes";
import type { MoveId } from "#enums/move-id";
import { BATTLE_STATS, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { TrainerSlot } from "#enums/trainer-slot";
import type { EnemyPokemon, PlayerPokemon, Pokemon } from "#field/pokemon";
import { playStatStageAnim } from "#field/stat-stage-anim";
import { playHitSound } from "#phases/damage-anim-phase";
import type { BattleView, Cue, OwnView, PokemonView } from "#pokelocke/pvp/protocol";
import type { Variant } from "#sprites/variant";
import { playTween } from "#utils/anim-utils";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** Loading takes this long at most. After that, the battle goes on without the picture. */
const LOAD_MS = 4000;
const RETRY_MS = 2000;

type SideView = PokemonView & Partial<Pick<OwnView, "hp" | "maxHp">>;

interface Actor {
  pokemon: Pokemon;
  view: SideView;
  hasFainted: boolean;
}

function wait(ms: number): Promise<void> {
  return new Promise(resolve => globalScene.time.delayedCall(ms, resolve));
}

/**
 * Acts out the battle of the main player for the boss player, with the sides swapped.
 * It uses the real field, plates and animations, but no battle takes place: the Pokemon only do as they are told.
 */
export class BattleStage {
  /** By where they stand here. */
  private readonly actors = new Map<BattlerIndex, Actor>();
  private isSet = false;
  /** Whether the friend's own side is the one that the main player fights. */
  private isTurnedAround = true;
  private readonly loadedMoves = new Map<MoveId, Promise<void>>();

  /** The own side is at the bottom, so for a boss player everybody stands where their opponent stands for the main player. */
  private getPlace(index: BattlerIndex): BattlerIndex {
    return this.isTurnedAround ? index ^ BattlerIndex.ENEMY : index;
  }

  // #region Who is on stage

  /**
   * Bring the stage up to date.
   * @param isInstant - Whether there is no time for entrances and exits
   */
  public async apply(view: BattleView, isInstant: boolean): Promise<void> {
    // Whoever joins in the middle of a battle has missed the entrance.
    isInstant ||= !this.isSet && view.turn > 0;
    if (!this.isSet) {
      this.set(view);
    }
    this.isTurnedAround = view.allyPlan === undefined;
    globalScene.currentBattle.double = view.isDouble;
    // Both should be done at the same time.
    globalScene.gameSpeed = view.speed;
    globalScene.waveCycleOffset = view.hour - globalScene.currentBattle.waveIndex + 40;
    globalScene.arena.terrain = view.terrain === TerrainType.NONE ? null : new Terrain(view.terrain);

    const wanted = new Map<BattlerIndex, SideView>();
    for (const own of view.own) {
      if (own.slot !== null) {
        wanted.set(own.slot, own);
      }
      this.prepareMoves(own.moves.map(({ id }) => id));
    }
    for (const foe of view.foes) {
      wanted.set(this.getPlace(foe.battlerIndex), foe);
      this.prepareMoves(foe.movesShown);
    }

    const leaving = [...this.actors].filter(([index, { view: old }]) => wanted.get(index)?.id !== old.id);
    await Promise.all(leaving.map(([index]) => this.leave(index, isInstant)));
    for (const [index, next] of wanted) {
      const actor = this.actors.get(index);
      if (!actor) {
        await this.enter(index, next, isInstant);
      } else if (actor.view.speciesId !== next.speciesId || actor.view.formIndex !== next.formIndex) {
        await this.transform(index, next);
      } else {
        await this.update(actor, next, isInstant);
      }
    }
  }

  private set(view: BattleView): void {
    this.isSet = true;
    globalScene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    globalScene.currentBattle = new Battle(globalScene.gameMode, {
      waveIndex: 1,
      battleType: BattleType.WILD,
      double: view.isDouble,
    });
    globalScene.newArena(view.biome);
    globalScene.arena.init();
    // Where they end up after sliding in, see `EncounterPhase`
    globalScene.arenaPlayer.setPosition(0, 0);
    globalScene.arenaEnemy.setPosition(20, 0);
    globalScene.trainer.setVisible(false);
    // Bosses do not gain experience, so they are not at a level cap either.
    globalScene.getMaxExpLevel = () => Number.MAX_SAFE_INTEGER;
  }

  public clear(): void {
    for (const { pokemon } of this.actors.values()) {
      pokemon.destroy();
    }
    this.actors.clear();
    this.seat();
    this.isSet = false;
  }

  /** Let the game know who is where. Animations look up their targets there. */
  private seat(): void {
    const getSide = (first: BattlerIndex) => {
      const [left, right] = [this.actors.get(first)?.pokemon, this.actors.get(first + 1)?.pokemon];
      return [left ?? right, right].filter(pokemon => pokemon !== undefined);
    };
    const playerParty = globalScene.getPlayerParty();
    playerParty.splice(0, playerParty.length, ...(getSide(BattlerIndex.PLAYER) as PlayerPokemon[]));
    if (globalScene.currentBattle) {
      globalScene.currentBattle.enemyParty = getSide(BattlerIndex.ENEMY) as EnemyPokemon[];
    }
  }

  private async create(index: BattlerIndex, view: SideView): Promise<Actor> {
    const species = getPokemonSpecies(view.speciesId);
    const dress = (pokemon: Pokemon) => {
      pokemon.formIndex = view.formIndex;
      pokemon.gender = view.gender;
      pokemon.shiny = view.shiny;
      pokemon.variant = view.variant as Variant;
      pokemon.pokeball = view.ball;
      pokemon.moveset = [];
      pokemon.generateName();
      this.show(pokemon, view);
    };
    const pokemon =
      index < BattlerIndex.ENEMY
        ? globalScene.addPlayerPokemon(
            species,
            view.level,
            0,
            view.formIndex,
            view.gender,
            view.shiny,
            view.variant as Variant,
            undefined,
            undefined,
            undefined,
            dress,
          )
        : globalScene.addEnemyPokemon(species, view.level, TrainerSlot.TRAINER, false, true, undefined, dress);
    pokemon.setVisible(false);
    let isLate = false;
    const loading = this.loadPicture(pokemon).then(() => {
      // Until now, a stand-in was on stage.
      if (isLate && pokemon.scene) {
        pokemon.playAnim();
      }
    });
    await Promise.race([loading, wait(LOAD_MS)]);
    isLate = true;
    const actor = { pokemon, view, hasFainted: false };
    this.actors.set(index, actor);
    this.seat();
    pokemon.setFieldPosition(view.position);
    (pokemon.getBattleInfo().getByName("overlay_exp_label") as Phaser.GameObjects.Image | null)?.setVisible(false);
    return actor;
  }

  /**
   * If the connection is lost before the picture is there, the game makes an animation without any frames,
   * which it would keep until the page is reloaded. So try again until the picture has arrived.
   */
  private async loadPicture(pokemon: Pokemon): Promise<void> {
    const { anims } = globalScene;
    while (pokemon.scene) {
      const key = pokemon.getBattleSpriteKey();
      if (anims.exists(key) && anims.get(key).frames.length === 0) {
        anims.remove(key);
      }
      await pokemon.loadAssets();
      if (anims.exists(key) && anims.get(key).frames.length > 0) {
        return;
      }
      await wait(RETRY_MS);
    }
  }

  /** Make a Pokemon look as described. The plate and the picture follow with their next update. */
  private show(pokemon: Pokemon, view: SideView): void {
    // These depend on things that only the main player's game knows.
    pokemon.getNameToRender = () => view.name;
    pokemon.getTypes = () => view.types;
    pokemon.level = view.level;
    if (view.maxHp !== undefined) {
      pokemon.stats[Stat.HP] = view.maxHp;
    }
    pokemon.hp = view.hp ?? Math.ceil(view.hpRatio * pokemon.getMaxHp());
    const hasStatus = view.status !== StatusEffect.NONE && view.status !== StatusEffect.FAINT;
    pokemon.status = hasStatus ? new Status(view.status) : null;
    BATTLE_STATS.forEach((stat, index) => pokemon.setStatStage(stat, view.stages[index]));
    pokemon.isTerastallized = view.tera !== null;
    if (view.tera !== null) {
      pokemon.teraType = view.tera;
    }
  }

  private async update(actor: Actor, view: SideView, isInstant: boolean): Promise<void> {
    const { pokemon, view: old } = actor;
    actor.view = view;
    if (actor.hasFainted) {
      return;
    }
    this.show(pokemon, view);
    if (old.tera !== view.tera) {
      pokemon.updateSpritePipelineData();
    }
    pokemon.setVisible(!view.isHidden);
    pokemon.getSprite().setVisible(true);
    pokemon.setFieldPosition(view.position, isInstant ? 0 : 500);
    await pokemon.updateInfo(isInstant);
  }

  private addToField(pokemon: Pokemon): void {
    globalScene.add.existing(pokemon);
    globalScene.field.add(pokemon);
    const own = this.actors.get(BattlerIndex.PLAYER)?.pokemon;
    if (!pokemon.isPlayer() && own?.isOnField()) {
      globalScene.field.moveBelow(pokemon as Phaser.GameObjects.GameObject, own);
    }
    void globalScene.updateFieldScale();
    pokemon.showInfo();
    pokemon.playAnim();
    pokemon.setVisible(true);
    pokemon.getSprite().setVisible(true);
  }

  private async enter(index: BattlerIndex, view: SideView, isInstant: boolean): Promise<void> {
    const { pokemon } = await this.create(index, view);
    if (isInstant) {
      this.addToField(pokemon);
      pokemon.setScale(pokemon.getSpriteScale());
      pokemon.setVisible(!view.isHidden);
      await pokemon.updateInfo(true);
      return;
    }

    // The same throw as in `SummonPhase`
    const isOwn = pokemon.isPlayer();
    const [offsetX, offsetY] = pokemon.getFieldPositionOffset();
    const ball = globalScene
      .addFieldSprite(isOwn ? 36 : 248, isOwn ? 80 : 44, "pb", getPokeballAtlasKey(view.ball))
      .setOrigin(0.5, 0.625);
    globalScene.field.add(ball);
    globalScene.tweens.add({ targets: ball, duration: 650, x: (isOwn ? 100 : 236) + offsetX });
    await playTween({ targets: ball, duration: 150, ease: "Cubic.easeOut", y: (isOwn ? 70 : 34) + offsetY });
    await playTween({
      targets: ball,
      duration: 500,
      ease: "Cubic.easeIn",
      angle: 1440,
      y: (isOwn ? 132 : 86) + offsetY,
    });
    globalScene.playSound("se/pb_rel");
    ball.destroy();

    this.addToField(pokemon);
    globalScene.animations.addPokeballOpenParticles(pokemon.x, pokemon.y - 16, view.ball);
    pokemon.setScale(0.5);
    pokemon.tint(getPokeballTintColor(view.ball));
    pokemon.untint(250, "Sine.easeIn");
    await playTween({ targets: pokemon, duration: 250, ease: "Sine.easeIn", scale: pokemon.getSpriteScale() });
    pokemon.getSprite().clearTint();
    pokemon.cry(view.hpRatio > 0.25 ? undefined : { rate: 0.85 });
    await pokemon.updateInfo(true);
    await wait(500);
  }

  private async leave(index: BattlerIndex, isInstant: boolean): Promise<void> {
    const { pokemon, view, hasFainted } = this.actors.get(index)!;
    if (!hasFainted && !isInstant) {
      void pokemon.hideInfo();
      globalScene.playSound("se/pb_rel");
      pokemon.tint(getPokeballTintColor(view.ball), 1, 250, "Sine.easeIn");
      await playTween({ targets: pokemon, duration: 250, ease: "Sine.easeIn", scale: 0.5 });
      pokemon.setVisible(false);
      // The plate is still on its way out.
      await wait(300);
    }
    this.actors.delete(index);
    this.seat();
    pokemon.destroy();
  }

  /** Swap the picture while it is too bright to see. */
  private async transform(index: BattlerIndex, view: SideView): Promise<void> {
    const { pokemon: old } = this.actors.get(index)!;
    globalScene.playSound("battle_anims/PRSFX- Transform");
    old.tint(0xffffff, 1, 400, "Sine.easeIn");
    await wait(400);
    const { pokemon } = await this.create(index, view);
    old.destroy();
    this.addToField(pokemon);
    pokemon.setScale(pokemon.getSpriteScale());
    pokemon.tint(0xffffff);
    pokemon.untint(400, "Sine.easeOut");
    await pokemon.updateInfo(true);
  }

  // #endregion
  // #region What they do

  private prepareMoves(moveIds: readonly MoveId[]): void {
    for (const moveId of moveIds) {
      void this.loadMove(moveId);
    }
  }

  private loadMove(moveId: MoveId): Promise<void> {
    let loading = this.loadedMoves.get(moveId);
    if (!loading) {
      loading = initMoveAnim(moveId).then(() => loadMoveAnimAssets([moveId], true));
      this.loadedMoves.set(moveId, loading);
    }
    return loading;
  }

  public async play(cue: Cue): Promise<void> {
    const user = "user" in cue ? this.actors.get(this.getPlace(cue.user)) : undefined;
    const target = "target" in cue ? this.actors.get(this.getPlace(cue.target)) : undefined;
    switch (cue.kind) {
      case "move":
      case "charge": {
        if (!user) {
          return;
        }
        await Promise.race([this.loadMove(cue.move), wait(LOAD_MS)]);
        const anim =
          cue.kind === "move"
            ? new MoveAnim(cue.move, user.pokemon, this.getPlace(cue.target))
            : new MoveChargeAnim(cue.charge, cue.move, user.pokemon);
        return new Promise(resolve => anim.play(false, resolve));
      }
      case "common":
        if (user) {
          const anim = new CommonBattleAnim(cue.anim, user.pokemon, target?.pokemon);
          await new Promise<void>(resolve => anim.play(false, resolve));
        }
        return;
      case "hit":
        playHitSound(cue.result);
        if (target && cue.isFlashing) {
          for (let step = 0; step < 6; step++) {
            target.pokemon.getSprite().setVisible(step % 2 === 1);
            await wait(100);
          }
        }
        return;
      case "stats":
        if (target?.pokemon.isOnField()) {
          await new Promise<void>(resolve => playStatStageAnim(target.pokemon, cue.isUp, resolve));
        }
        return;
      case "faint":
        if (target) {
          await this.faint(target);
        }
        return;
      case "ability":
        if (user) {
          await globalScene.abilityBar.showAbility(
            user.pokemon.getNameToRender(),
            cue.ability,
            cue.isPassive,
            user.pokemon.isPlayer(),
          );
          void wait(1500).then(() => globalScene.abilityBar.hide());
        }
    }
  }

  private async faint(actor: Actor): Promise<void> {
    if (actor.hasFainted) {
      return;
    }
    const { pokemon } = actor;
    actor.hasFainted = true;
    pokemon.hp = 0;
    await pokemon.updateInfo();
    await new Promise<void>(resolve => pokemon.faintCry(resolve));
    void pokemon.hideInfo();
    globalScene.playSound("se/faint");
    await playTween({ targets: pokemon, duration: 500, y: pokemon.y + 150, ease: "Sine.easeIn" });
    // Off the field, it would still be drawn, but that needs a field.
    pokemon.setVisible(false);
    globalScene.field.remove(pokemon);
  }

  // #endregion
}
