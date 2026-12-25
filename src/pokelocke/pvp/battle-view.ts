/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { SemiInvulnerableTag } from "#data/battler-tags";
import { TerrainType } from "#data/terrain";
import { FieldPosition } from "#enums/field-position";
import { StatusEffect } from "#enums/status-effect";
import { WeatherType } from "#enums/weather-type";
import type { Pokemon } from "#field/pokemon";
import { isPartners } from "#pokelocke/coop/owners";
import type { BattleView, FoeView, OwnView, PokemonView } from "#pokelocke/pvp/protocol";
import { getCurrentPokelockeBattle } from "#pokelocke/run/battle-setup";

/**
 * Everything the boss player may know about the battle right now.
 * What they have not seen of the main player's team is left out here, so it never gets to their browser.
 */
export function createBattleView(): BattleView {
  return {
    ...createSceneView(),
    foes: globalScene
      .getPlayerField()
      .filter(pokemon => pokemon.isOnField())
      .map(createFoeView),
    own: globalScene.getEnemyParty().map(createOwnView),
  };
}

/** The same battle for a friend on the player's side, who sees everything about their team. */
export function createCoopView(allyPlan: string): BattleView {
  return {
    ...createSceneView(),
    foes: globalScene
      .getEnemyField()
      .filter(pokemon => pokemon.isOnField())
      .map(createFoeView),
    own: globalScene
      .getPlayerParty()
      .map((pokemon, index) => ({ ...createOwnView(pokemon, index), isAllys: !isPartners(pokemon) })),
    allyPlan,
  };
}

/** The battle for those who watch the player, and see what the player sees. */
export function createWatchView(): BattleView {
  const view = createCoopView("");
  return { ...view, own: view.own.map(pokemon => ({ ...pokemon, isAllys: false })) };
}

function createSceneView(): Omit<BattleView, "foes" | "own"> {
  const { currentBattle, arena } = globalScene;
  return {
    trainer: currentBattle.trainer?.getName() ?? "",
    place: getCurrentPokelockeBattle()?.node.label ?? "",
    biome: arena.biomeId,
    turn: currentBattle.turn,
    speed: globalScene.gameSpeed,
    hour: (currentBattle.waveIndex + globalScene.waveCycleOffset) % 40,
    isDouble: currentBattle.double,
    weather: arena.weather?.weatherType ?? WeatherType.NONE,
    terrain: arena.terrain?.terrainType ?? TerrainType.NONE,
  };
}

/** Numbers for the main player's Pokemon in the order in which they are seen. Their real ids say something about them. */
const seenIds = new WeakMap<Pokemon, number>();
let seenCount = 0;

function getSeenId(pokemon: Pokemon): number {
  const id = seenIds.get(pokemon) ?? ++seenCount;
  seenIds.set(pokemon, id);
  return id;
}

/** Pokemon in disguise look like whoever they pretend to be. */
function createPokemonView(pokemon: Pokemon): PokemonView {
  const { speciesId, formIndex } = pokemon.getSpeciesForm(true, true);
  return {
    id: pokemon.id,
    name: pokemon.getNameToRender(),
    speciesId,
    formIndex,
    gender: pokemon.getGender(true, true),
    shiny: pokemon.isShiny(true),
    variant: pokemon.getVariant(true),
    level: pokemon.level,
    hpRatio: pokemon.getHpRatio(true),
    status: pokemon.isFainted() ? StatusEffect.FAINT : (pokemon.status?.effect ?? StatusEffect.NONE),
    types: pokemon.getTypes(true, false, false, true),
    stages: [...pokemon.getStatStages()],
    tera: pokemon.isTerastallized ? pokemon.getTeraType() : null,
    ball: pokemon.getPokeball(true),
    position: pokemon.fieldPosition ?? FieldPosition.CENTER,
    isHidden: !!pokemon.getTag(SemiInvulnerableTag),
  };
}

function createFoeView(pokemon: Pokemon): FoeView {
  const { abilityRevealed, movesShown } = pokemon.waveData;
  return {
    ...createPokemonView(pokemon),
    id: getSeenId(pokemon),
    battlerIndex: pokemon.getBattlerIndex(),
    movesShown: [...movesShown],
    ability: abilityRevealed ? pokemon.getAbility().id : null,
  };
}

function createOwnView(pokemon: Pokemon, index: number): OwnView {
  return {
    ...createPokemonView(pokemon),
    slot: pokemon.isOnField() ? index : null,
    hp: pokemon.hp,
    maxHp: pokemon.getMaxHp(),
    moves: pokemon.getMoveset().map(move => ({
      id: move.moveId,
      pp: move.getMovePp() - move.ppUsed,
      maxPp: move.getMovePp(),
    })),
    ability: pokemon.getAbility().id,
    items: pokemon.getHeldItems().map(item => item.type.name),
  };
}
