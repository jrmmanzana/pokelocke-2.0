/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { EntryHazardTag } from "#data/arena-tag";
import { allMoves } from "#data/data-lists";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { BATTLE_STATS, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { WeatherType } from "#enums/weather-type";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { type Playstyle, WEATHER_USES } from "#pokelocke/run/playstyles";

/**
 * What moves are worth that pay off later: status, hazards, weather and the like.
 * The values compare to those of attacks in `boss-moves.ts`, which are percent of the target's remaining HP.
 */

/** What each benched opponent makes a hazard worth. */
const HAZARD_VALUES: Readonly<Partial<Record<ArenaTagType, number>>> = {
  [ArenaTagType.STEALTH_ROCK]: 11,
  [ArenaTagType.SPIKES]: 10,
  [ArenaTagType.STICKY_WEB]: 8,
  [ArenaTagType.TOXIC_SPIKES]: 8,
};
/** Another layer adds less than the one before. */
const LAYER_FACTOR = 0.6;
const WEATHER_VALUE = 9;

export interface Situation {
  /** The share of its remaining HP that the boss may lose this turn. */
  threat: number;
  /** The chance to act before the opponents, if nobody uses a priority move. */
  firstChance: number;
  style: Playstyle;
}

/** The team that a Pokemon belongs to. The AI treats its own side as the side of the boss, whoever plays it. */
export function getOwnParty(pokemon: Pokemon): readonly EnemyPokemon[] {
  return pokemon.isPlayer()
    ? (globalScene.getPlayerParty() as readonly Pokemon[] as readonly EnemyPokemon[])
    : globalScene.getEnemyParty();
}

export function getSide(pokemon: Pokemon): ArenaTagSide {
  return pokemon.isPlayer() ? ArenaTagSide.PLAYER : ArenaTagSide.ENEMY;
}

const getOtherSide = (pokemon: Pokemon) => (pokemon.isPlayer() ? ArenaTagSide.ENEMY : ArenaTagSide.PLAYER);

/** The number of team members that have not come out. A human can count Poke Balls, too. */
function countBench(side: Pokemon): number {
  return getOwnParty(side).filter(member => !member.isOnField() && !member.isFainted()).length;
}

/** The share of its full HP that a Pokemon loses at the end of the turn, whatever anybody does. */
export function getResidualDamage(pokemon: Pokemon): number {
  const { status } = pokemon;
  let share = pokemon.getTag(BattlerTagType.SEEDED) ? 1 / 8 : 0;
  if (status?.effect === StatusEffect.TOXIC) {
    share += (status.toxicTurnCount + 1) / 16;
  } else if (status?.effect === StatusEffect.POISON) {
    share += 1 / 8;
  } else if (status?.effect === StatusEffect.BURN) {
    share += 1 / 16;
  }
  return share;
}

function countHazards(side: ArenaTagSide): number {
  return globalScene.arena
    .findTagsOnSide(tag => tag instanceof EntryHazardTag, side)
    .reduce((total, tag) => total + (tag as EntryHazardTag).layers, 0);
}

const countBoosts = (pokemon: Pokemon) =>
  BATTLE_STATS.reduce((total, stat) => total + Math.max(0, pokemon.getStatStage(stat)), 0);

/** A move that shields its user for a turn. The engine only lets it succeed while moves are being carried out. */
export function isProtection(move: Move): boolean {
  return move.hasAttr("ProtectAttr") && move.id !== MoveId.ENDURE;
}

/**
 * The value of a status move for the course of the battle.
 * @returns `undefined` if there is nothing special about it, so that its direct effect counts
 */
export function getStrategicValue(
  boss: EnemyPokemon,
  target: Pokemon,
  move: Move,
  situation: Situation,
): number | undefined {
  const { style } = situation;
  if (isProtection(move)) {
    return getProtectionValue(boss, situation);
  }
  const [hazard] = move.getAttrs("AddArenaTrapTagAttr");
  if (hazard) {
    return getHazardValue(boss, hazard.tagType) * style.hazards;
  }
  const [weather] = move.getAttrs("WeatherChangeAttr");
  if (weather) {
    return getWeatherValue(boss, weather.weatherType) * style.weather;
  }
  const [status] = move.getAttrs("StatusEffectAttr");
  if (status && target !== boss) {
    return getAilmentValue(boss, target, move, status.effect, situation);
  }
  return getFieldValue(boss, target, move, situation);
}

/** Protecting is worth what poison and the like do in the meantime. Twice in a row is a gamble. */
function getProtectionValue(boss: EnemyPokemon, { threat, style }: Situation): number {
  const [last] = boss.getLastXMoves(1);
  if (last && last.result === MoveResult.SUCCESS && allMoves[last.move]?.hasAttr("ProtectAttr")) {
    return -20;
  }
  const opponents = boss.getOpponents();
  const gains = opponents.map(opponent => {
    const share = (getResidualDamage(opponent) * opponent.getMaxHp()) / Math.max(1, opponent.hp);
    return 140 * Math.min(1, share) + (share >= 1 ? 60 : 0);
  });
  const gain = gains.reduce((a, b) => a + b, 0);
  if (gain <= 0) {
    return 0;
  }
  const saved = 30 * Math.min(1, threat) * boss.getHpRatio();
  return (gain + saved) * style.stall - 140 * getResidualDamage(boss);
}

function getHazardValue(boss: EnemyPokemon, tagType: ArenaTagType): number {
  const layers = (globalScene.arena.getTagOnSide(tagType, getOtherSide(boss)) as EntryHazardTag | undefined)?.layers;
  const bench = countBench(boss.getOpponents()[0]);
  return bench === 0 ? -20 : (HAZARD_VALUES[tagType] ?? 8) * bench * LAYER_FACTOR ** (layers ?? 0);
}

/** How much a Pokemon gets out of a kind of weather. */
export function getWeatherUse(pokemon: Pokemon, weatherType: WeatherType): number {
  const use = WEATHER_USES[weatherType];
  if (!use) {
    return 0;
  }
  let score = use.abilities.some(ability => pokemon.hasAbility(ability)) ? 2 : 0;
  // What the player's Pokemon know is not for the boss to see.
  const moves = pokemon.isPlayer()
    ? [...pokemon.waveData.movesShown].map(moveId => allMoves[moveId])
    : pokemon.getMoveset().map(move => move.getMove());
  const attacks = moves.filter(move => move.category !== MoveCategory.STATUS);
  score += attacks.some(move => move.type === use.strongType) || moves.some(({ id }) => use.moves.includes(id)) ? 1 : 0;
  score -= attacks.some(move => move.type === use.weakType) ? 1 : 0;
  score += use.toughType !== undefined && pokemon.isOfType(use.toughType) ? 1 : 0;
  return score;
}

function getWeatherValue(boss: EnemyPokemon, weatherType: WeatherType): number {
  const team = getOwnParty(boss).filter(member => !member.isFainted());
  const gain = team.reduce((total, member) => total + getWeatherUse(member, weatherType), 0);
  const harm = boss.getOpponents().reduce((total, opponent) => total + getWeatherUse(opponent, weatherType), 0);
  const current = globalScene.arena.weather?.weatherType;
  // Weather that helps the team already is worth keeping.
  const loss = current === undefined ? 0 : team.reduce((total, member) => total + getWeatherUse(member, current), 0);
  return WEATHER_VALUE * (gain - 2 * harm - loss);
}

function getAilmentValue(
  boss: EnemyPokemon,
  target: Pokemon,
  move: Move,
  effect: StatusEffect,
  { threat, firstChance, style }: Situation,
): number {
  if (target.status || !target.canSetStatus(effect, true, false, boss) || isBehindSubstitute(boss, target, move)) {
    return -20;
  }
  const { baseStats } = target.getSpeciesForm(true);
  let value: number;
  switch (effect) {
    case StatusEffect.TOXIC:
      value = 45;
      break;
    case StatusEffect.PARALYSIS:
      // Most of it is the lost speed, which only matters to those who are slower.
      value = 22 + 40 * (1 - firstChance);
      break;
    case StatusEffect.BURN:
      value = baseStats[Stat.ATK] > baseStats[Stat.SPATK] ? 58 : 26;
      break;
    case StatusEffect.SLEEP:
      value = 65;
      break;
    default:
      value = 28;
  }
  // It takes time to pay off, for the boss as well as against the target.
  const time = 1 - (0.7 * Math.max(0, Math.min(1, threat) - 0.4)) / 0.6;
  return value * time * (0.3 + 0.7 * target.getHpRatio()) * style.status;
}

const isBehindSubstitute = (boss: EnemyPokemon, target: Pokemon, move: Move) => move.hitsSubstitute(boss, target);

function getFieldValue(
  boss: EnemyPokemon,
  target: Pokemon,
  move: Move,
  { threat, firstChance, style }: Situation,
): number | undefined {
  const ownBench = countBench(boss);
  const { baseStats } = boss.getOpponents()[0].getSpeciesForm(true);
  const isPhysical = baseStats[Stat.ATK] >= baseStats[Stat.SPATK];
  switch (move.id) {
    case MoveId.LEECH_SEED:
      return isBehindSubstitute(boss, target, move) ? -20 : 32 * (1 - 0.5 * Math.min(1, threat)) * style.stall;
    case MoveId.REFLECT:
      return (10 + 8 * ownBench) * (isPhysical ? 1 : 0.5) * style.hazards;
    case MoveId.LIGHT_SCREEN:
      return (10 + 8 * ownBench) * (isPhysical ? 0.5 : 1) * style.hazards;
    case MoveId.AURORA_VEIL:
      return (15 + 10 * ownBench) * style.hazards;
    case MoveId.TRICK_ROOM:
      // Using it again would end it.
      return globalScene.arena.getTag(ArenaTagType.TRICK_ROOM) ? -50 : 70 * (0.5 - firstChance);
    case MoveId.TAILWIND:
      return 35 * (1 - firstChance);
    case MoveId.TAUNT: {
      const isPassive = [...target.waveData.movesShown].some(id => allMoves[id].category === MoveCategory.STATUS);
      return target.getTag(BattlerTagType.TAUNT) ? -20 : isPassive ? 30 : 8;
    }
    case MoveId.HAZE:
      return 14 * (boss.getOpponents().reduce((sum, foe) => sum + countBoosts(foe), 0) - countBoosts(boss)) - 5;
    case MoveId.ROAR:
    case MoveId.WHIRLWIND:
      return countBench(target) === 0 ? -50 : 12 * (countHazards(getOtherSide(boss)) + countBoosts(target)) - 5;
    case MoveId.DEFOG:
      return 8 * (countHazards(getSide(boss)) * ownBench - countHazards(getOtherSide(boss)) * countBench(target)) - 5;
    default:
      return;
  }
}
