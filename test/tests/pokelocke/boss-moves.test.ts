import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { Command } from "#enums/command";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { TrainerSlot } from "#enums/trainer-slot";
import type { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { createHeldItemModifier } from "#pokelocke/items/held-item-bridge";
import { getDanger } from "#pokelocke/run/battle-odds";
import { pickSwitch } from "#pokelocke/run/boss-moves";
import { getBossTemper } from "#pokelocke/run/enemy-tactics";
import { TYPICAL_ERROR } from "#pokelocke/run/judgement";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { withVisibleInfo } from "#pokelocke/run/visible-info";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke bosses", () => {
  // These are about what bosses make of their estimates, not about how good those are.
  const typicalError = { ...TYPICAL_ERROR };
  afterAll(() => void Object.assign(TYPICAL_ERROR, typicalError));

  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    Object.assign(TYPICAL_ERROR, { worst: 0, best: 0 });
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .startingLevel(50)
      .enemyLevel(50);
  });

  async function start(
    enemySpecies: SpeciesId,
    moves: MoveId[],
    playerSpecies: SpeciesId,
  ): Promise<[EnemyPokemon, PlayerPokemon]> {
    game.override.enemySpecies(enemySpecies).enemyMoveset(moves);
    await game.classicMode.startBattle(playerSpecies);
    const { scene } = game;
    scene.gameMode.isNuzlockeRoguelite = true;
    scene.pokelocke = createInitialPokelockeSessionData("boss");
    const sequence = getPokelockeBattleSequence(scene.pokelocke.generatedPlan);
    scene.pokelocke.progress.nextBattleIndex =
      sequence.findIndex(battle => battle.step.opponent?.threatBand === "boss") + 1;
    return [game.field.getEnemyPokemon(), game.field.getPlayerPokemon()];
  }

  /** The move picked with every possible roll of the dice, which has to be one and the same. */
  function pick(enemy: EnemyPokemon): MoveId {
    const picks = [0, 0.5, 0.99].map(roll => {
      vi.spyOn(game.scene, "randBattleSeedInt").mockImplementation((range, min = 0) => min + Math.floor(range * roll));
      return enemy.getNextMove().move;
    });
    expect(new Set(picks).size).toBe(1);
    return picks[0];
  }

  it.each([
    [
      "the super effective move",
      SpeciesId.STARMIE,
      [MoveId.SURF, MoveId.THUNDERBOLT, MoveId.PSYCHIC],
      SpeciesId.GYARADOS,
      MoveId.THUNDERBOLT,
    ],
    [
      "the move of its stronger stat",
      SpeciesId.MACHAMP,
      [MoveId.FOCUS_BLAST, MoveId.BRICK_BREAK],
      SpeciesId.SNORLAX,
      MoveId.BRICK_BREAK,
    ],
    [
      "the target's weaker defense",
      SpeciesId.MEW,
      [MoveId.BODY_SLAM, MoveId.HYPER_VOICE],
      SpeciesId.CLOYSTER,
      MoveId.HYPER_VOICE,
    ],
    [
      "no move the target is immune to",
      SpeciesId.GARCHOMP,
      [MoveId.EARTHQUAKE, MoveId.DRAGON_CLAW],
      SpeciesId.PIDGEOT,
      MoveId.DRAGON_CLAW,
    ],
    [
      "a single strong hit over one that needs a rest",
      SpeciesId.SNORLAX,
      [MoveId.GIGA_IMPACT, MoveId.BODY_SLAM],
      SpeciesId.SLOWBRO,
      MoveId.BODY_SLAM,
    ],
  ] as const)("always picks %s", async (_, species, moves, target, expected) => {
    const [enemy] = await start(species, [...moves], target);
    expect(pick(enemy)).toBe(expected);
  });

  it("takes a knockout with its most reliable move", async () => {
    const [enemy, player] = await start(
      SpeciesId.STARMIE,
      [MoveId.HYDRO_PUMP, MoveId.SURF, MoveId.THUNDER_WAVE, MoveId.RECOVER],
      SpeciesId.SNORLAX,
    );
    player.hp = 10;
    expect(pick(enemy)).toBe(MoveId.SURF);
  });

  it("strikes first when it would not survive to strike second", async () => {
    const [enemy, player] = await start(SpeciesId.SNORLAX, [MoveId.BODY_SLAM, MoveId.QUICK_ATTACK], SpeciesId.ALAKAZAM);
    expect(pick(enemy)).toBe(MoveId.BODY_SLAM);
    enemy.hp = 5;
    player.hp = 10;
    expect(pick(enemy)).toBe(MoveId.QUICK_ATTACK);
  });

  it("sets up only while it is safe", async () => {
    const [enemy] = await start(SpeciesId.SNORLAX, [MoveId.BODY_SLAM, MoveId.SWORDS_DANCE], SpeciesId.SHUCKLE);
    expect(pick(enemy)).toBe(MoveId.SWORDS_DANCE);
    enemy.setStatStage(Stat.ATK, 2);
    expect(pick(enemy)).toBe(MoveId.BODY_SLAM);
    enemy.setStatStage(Stat.ATK, 0);
    enemy.hp = Math.floor(enemy.getMaxHp() * 0.3);
    expect(pick(enemy)).toBe(MoveId.BODY_SLAM);
  });

  describe("in danger", () => {
    /** Put a team member on the bench, ready to come in. */
    function addToBench(species: SpeciesId, moves: MoveId[]): void {
      game.override.enemySpecies(species);
      const member = game.scene.addEnemyPokemon(getPokemonSpecies(species), 50, TrainerSlot.NONE);
      vi.spyOn(member, "getMoveset").mockReturnValue(moves.map(move => new PokemonMove(move)));
      game.scene.getEnemyParty().push(member);
    }
    /** The switch made whatever the dice say, or "either" if it is a close call. */
    const decide = (enemy: EnemyPokemon) => {
      const [low, high] = [0, 99].map(roll => {
        vi.spyOn(game.scene, "randBattleSeedInt").mockReturnValue(roll);
        return withVisibleInfo(() => pickSwitch(enemy));
      });
      return low === high ? low : "either";
    };

    it("knows the range of what may happen without knowing the IVs", async () => {
      const [enemy, player] = await start(SpeciesId.FERROTHORN, [MoveId.POWER_WHIP], SpeciesId.CHARIZARD);
      const danger = () => withVisibleInfo(() => getDanger(enemy, player)).faintChance;
      expect(danger()).toBeGreaterThan(0.95);
      player.ivs.fill(0);
      player.calculateStats();
      expect(danger()).toBeGreaterThan(0.95);

      // Somewhere in between, it depends on the IVs, the nature and the roll.
      const { share } = withVisibleInfo(() => getDanger(enemy, player));
      vi.spyOn(enemy, "getAttackDamage").mockReturnValue({
        cancelled: false,
        result: HitResult.EFFECTIVE,
        damage: enemy.hp,
      });
      expect(share).toBeGreaterThan(1);
      expect(danger()).toBeGreaterThan(0);
      expect(danger()).toBeLessThan(1);
    });

    it("switches to a team member that can take the hit", async () => {
      const [enemy] = await start(SpeciesId.FERROTHORN, [MoveId.POWER_WHIP], SpeciesId.CHARIZARD);
      expect(decide(enemy)).toBeNull();
      addToBench(SpeciesId.SCIZOR, [MoveId.X_SCISSOR]);
      expect(decide(enemy)).toBeNull();
      addToBench(SpeciesId.MILOTIC, [MoveId.SURF]);
      expect(decide(enemy)).toBe(2);
    });

    it("sacrifices a weakened Pokemon instead of letting a healthy one take the hit", async () => {
      const [enemy] = await start(SpeciesId.FERROTHORN, [MoveId.POWER_WHIP], SpeciesId.CHARIZARD);
      addToBench(SpeciesId.MILOTIC, [MoveId.SURF]);
      expect(decide(enemy)).toBe(1);
      enemy.hp = Math.floor(enemy.getMaxHp() * 0.1);
      expect(decide(enemy)).toBeNull();
    });

    it("stays if it knocks out first", async () => {
      const [enemy, player] = await start(SpeciesId.WEAVILE, [MoveId.NIGHT_SLASH], SpeciesId.INFERNAPE);
      addToBench(SpeciesId.MILOTIC, [MoveId.SURF]);
      player.hp = 5;
      expect(decide(enemy)).toBeNull();
    });

    it("switches sooner the more careful the trainer is", async () => {
      const [enemy] = await start(SpeciesId.FERROTHORN, [MoveId.POWER_WHIP], SpeciesId.CHARIZARD);
      addToBench(SpeciesId.MILOTIC, [MoveId.SURF]);
      const { opponent } = getPokelockeBattleSequence(game.scene.pokelocke!.generatedPlan)[
        game.scene.pokelocke!.progress.nextBattleIndex - 1
      ].step;
      /** The lowest HP, in percent, at which it still switches for sure. */
      const thresholds = (
        [
          ["bold", PokemonType.FIRE],
          ["balanced", PokemonType.NORMAL],
          ["careful", PokemonType.STEEL],
        ] as const
      ).map(([name, type]) => {
        opponent!.typeHint = type;
        expect(getBossTemper().name).toBe(name);
        return Array.from({ length: 100 }, (_, i) => i + 1).find(percent => {
          enemy.hp = Math.ceil((enemy.getMaxHp() * percent) / 100);
          return decide(enemy) === 1;
        });
      });
      console.log("Switch thresholds:", thresholds.join());
      expect(thresholds[2] ?? 101).toBeLessThan(thresholds[0] ?? 101);
    });

    it("remembers the moves it has seen after a switch", async () => {
      const [enemy, player] = await start(SpeciesId.SNORLAX, [MoveId.BODY_SLAM], SpeciesId.MILOTIC);
      vi.spyOn(player, "getMoveset").mockReturnValue([new PokemonMove(MoveId.FOCUS_BLAST)]);
      const danger = () => withVisibleInfo(() => getDanger(enemy, player)).share;
      const before = danger();
      player.pushMoveHistory({ move: MoveId.FOCUS_BLAST, targets: [], useMode: MoveUseMode.NORMAL });
      const after = danger();
      expect(after).toBeGreaterThan(before);
      player.resetSummonData();
      expect(danger()).toBe(after);
      player.resetWaveData();
      expect(danger()).toBe(before);
    });

    it("stays in an even fight", async () => {
      const [enemy] = await start(SpeciesId.SNORLAX, [MoveId.BODY_SLAM], SpeciesId.MILOTIC);
      addToBench(SpeciesId.VENUSAUR, [MoveId.GIGA_DRAIN]);
      expect(decide(enemy)).toBeNull();
    });
  });

  it("decides without exact stats, held items, hidden abilities or the player's choice", async () => {
    const [enemy, player] = await start(SpeciesId.MEW, [MoveId.BODY_SLAM, MoveId.PSYCHIC], SpeciesId.SNORLAX);
    const damage = () =>
      withVisibleInfo(() => player.getAttackDamage({ source: enemy, move: enemy.getMoveset()[1].getMove() }).damage);
    const before = damage();
    const { stats, hp } = player;

    game.scene.addModifier(createHeldItemModifier("assault-vest", player)!, true, false, false, true);
    player.stats = stats.map((stat, index) => (index === Stat.HP ? stat : stat * 3));
    game.override.ability(AbilityId.ICE_SCALES);
    const command = {
      command: Command.FIGHT,
      move: { move: MoveId.SPLASH, targets: [BattlerIndex.PLAYER], useMode: MoveUseMode.NORMAL },
    };
    game.scene.currentBattle.turnCommands[BattlerIndex.PLAYER] = command;

    expect(damage()).toBe(before);
    withVisibleInfo(() => {
      expect(player.getHeldItems()).toHaveLength(0);
      expect(game.scene.currentBattle.turnCommands[BattlerIndex.PLAYER]).toBeNull();
    });
    // Everything is back in place afterwards.
    expect(player.getHeldItems()).toHaveLength(1);
    expect(player.hp).toBe(hp);
    expect(player.stats[Stat.DEF]).toBe(stats[Stat.DEF] * 3);
    expect(game.scene.currentBattle.turnCommands[BattlerIndex.PLAYER]).toBe(command);
  });

  it("never holds a second item, not even a stolen one", async () => {
    const [enemy, player] = await start(SpeciesId.MEW, [MoveId.THIEF], SpeciesId.SNORLAX);
    const item = createHeldItemModifier("leftovers", player)!;
    game.scene.addModifier(item, true, false, false, true);
    void game.scene.addEnemyModifier(createHeldItemModifier("life-orb", enemy)!, true, true);
    expect(game.scene.tryTransferHeldItemModifier(item, enemy, false)).toBe(false);
    expect(enemy.getHeldItems()).toHaveLength(1);
    expect(player.getHeldItems()).toHaveLength(1);
  });
});
