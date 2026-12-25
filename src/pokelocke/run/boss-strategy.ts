/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { EntryHazardTag } from "#data/arena-tag";
import { allMoves } from "#data/data-lists";
import type { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { BATTLE_STATS, type BattleStat, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { WeatherType } from "#enums/weather-type";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import type { Effect, Prospect } from "#pokelocke/run/foresight";
import { PLAYSTYLES, type Playstyle, WEATHER_USES } from "#pokelocke/run/playstyles";

/**
 * What moves do that pay off later: healing, status, hazards, weather and the like.
 * `foresight.ts` works out whether that is worth a turn, on the scale of the attacks in `boss-moves.ts`,
 * which are percent of the target's remaining HP.
 */

/** What each benched opponent makes a hazard worth. */
const HAZARD_VALUES: Readonly<Partial<Record<ArenaTagType, number>>> = {
  [ArenaTagType.STEALTH_ROCK]: 15,
  [ArenaTagType.SPIKES]: 13,
  [ArenaTagType.STICKY_WEB]: 10,
  [ArenaTagType.TOXIC_SPIKES]: 10,
};
/** Another layer adds less than the one before. */
const LAYER_FACTOR = 0.6;
const WEATHER_VALUE = 9;
/** What a status condition is worth besides what it does right now. */
const LASTING_VALUE = 10;
/** Above this, healing would be a waste, however long it takes. */
const MAX_HP_TO_HEAL = 0.7;
/** The least HP to have for a Substitute, which costs a quarter. */
const MIN_HP_FOR_DECOY = 0.4;
/** How much a playstyle that is twice as fond of a kind of move adds to it. */
const STYLE_BIAS = 25;

export interface Situation {
  /** The share of its remaining HP that the boss may lose this turn. */
  threat: number;
  /** The chance to act before the opponents, if nobody uses a priority move. */
  firstChance: number;
  style: Playstyle;
  /** Whether the opponent spends the turn on switching. */
  isFree?: boolean | undefined;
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

const getBias = (weight: number) => STYLE_BIAS * (weight - 1);

/** Something that takes a turn, unless there is nothing to gain. */
const spendTurn = (payoff: number): Prospect | number => (payoff > 0 ? { payoff } : payoff);

/**
 * What a status move does for the course of the battle.
 * @returns A number if it is worth that much no matter what comes next,
 * or `undefined` if there is nothing special about it, so that its direct effect counts
 */
export function getProspect(
  boss: EnemyPokemon,
  target: Pokemon,
  move: Move,
  situation: Situation,
): Prospect | number | undefined {
  const { style, firstChance } = situation;
  const isHurt = boss.getHpRatio() <= MAX_HP_TO_HEAL;
  if (isProtection(move)) {
    return getProtection(boss, situation);
  }
  const [hazard] = move.getAttrs("AddArenaTrapTagAttr");
  if (hazard) {
    return spendTurn(getHazardValue(boss, hazard.tagType) * style.hazards);
  }
  const [weather] = move.getAttrs("WeatherChangeAttr");
  if (weather) {
    const payoff = getWeatherValue(boss, weather.weatherType) * style.weather;
    return payoff > 0 ? { payoff, effect: getWeatherEffect(boss, target, weather.weatherType, firstChance) } : payoff;
  }
  const [status] = move.getAttrs("StatusEffectAttr");
  if (status && target !== boss) {
    return getAilment(boss, target, move, status.effect, situation);
  }
  if (move.hasAttr("HealAttr") && target === boss) {
    // Rest heals everything, and takes the next two turns as well.
    const effect = move.id === MoveId.REST ? { heal: 1, idle: 2 } : { heal: 0.5 };
    return isHurt ? { payoff: getBias(style.stall), effect } : 0;
  }
  return getFieldValue(boss, target, move, situation);
}

/** Protecting is worth what poison and the like do in the meantime. Twice in a row is a gamble. */
function getProtection(boss: EnemyPokemon, { style, isFree }: Situation): Prospect | number {
  const [last] = boss.getLastXMoves(1);
  if (last && last.result === MoveResult.SUCCESS && allMoves[last.move]?.hasAttr("ProtectAttr")) {
    return -20;
  }
  const isWaiting = !isFree && boss.getOpponents().some(opponent => getResidualDamage(opponent) > 0);
  // It takes the patience of a stalling boss.
  return isWaiting ? { payoff: 50 * (style.stall - PLAYSTYLES.stall.stall), effect: { foeIdle: 1 } } : 0;
}

/** What a stage of attack or speed is worth against each of the opponents that are still to come, up to three. */
const SWEEP_VALUE = 8;

/** Boosting its own stats pays off only with the time to use it. */
export function getSetup(boss: EnemyPokemon, target: Pokemon, move: Move, situation: Situation): Prospect | null {
  const { threat, firstChance, style } = situation;
  const changes = move.getAttrs("StatStageChangeAttr").filter(attr => attr.selfTarget);
  const getStages = (stat: BattleStat) =>
    changes.reduce((total, attr) => total + (attr.stats.includes(stat) ? attr.stages : 0), 0);
  const raised = changes.filter(attr => attr.stages > 0).flatMap(attr => attr.stats);
  if (
    raised.length === 0
    || raised.some(stat => boss.getStatStage(stat) >= 2)
    || threat > style.setupRisk
    || boss.getHpRatio() <= 0.5
  ) {
    return null;
  }
  const [attack, defense] = [
    boss.getStat(Stat.ATK, false) >= boss.getStat(Stat.SPATK, false) ? Stat.ATK : Stat.SPATK,
    isPhysicalAttacker(target) ? Stat.DEF : Stat.SPDEF,
  ] as const;
  const power = getStages(attack);
  const bulk = getStages(defense);
  const speed = getStages(Stat.SPD);
  const useful = Math.max(0, power) + Math.max(0, firstChance < 0.9 || power > 0 ? speed : 0);
  return {
    payoff: SWEEP_VALUE * useful * Math.min(3, countBench(target)) + getBias(style.setup),
    effect: {
      dealtFactor: 1 + 0.5 * Math.max(0, power),
      takenFactor: bulk >= 0 ? 2 / (2 + bulk) : (2 - bulk) / 2,
      firstChance: speed > 0 ? Math.max(firstChance, 0.9) : firstChance,
    },
  };
}

function getHazardValue(boss: EnemyPokemon, tagType: ArenaTagType): number {
  const layers = (globalScene.arena.getTagOnSide(tagType, getOtherSide(boss)) as EntryHazardTag | undefined)?.layers;
  const bench = countBench(boss.getOpponents()[0]);
  return bench === 0 ? -20 : (HAZARD_VALUES[tagType] ?? 8) * bench * LAYER_FACTOR ** (layers ?? 0);
}

/**
 * Abilities such as Chlorophyll only count as active once the weather is there.
 * Those that the boss does not know of are suppressed (`visible-info.ts`), and stay a secret.
 */
const hasDormantAbility = (pokemon: Pokemon, ability: AbilityId) =>
  !pokemon.summonData.abilitySuppressed && pokemon.hasAbility(ability, false);

/** How much a Pokemon gets out of a kind of weather. */
export function getWeatherUse(pokemon: Pokemon, weatherType: WeatherType): number {
  const use = WEATHER_USES[weatherType];
  if (!use) {
    return 0;
  }
  let score = use.abilities.some(ability => hasDormantAbility(pokemon, ability)) ? 2 : 0;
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

/** What the weather does for the Pokemon that brings it. */
function getWeatherEffect(boss: EnemyPokemon, target: Pokemon, weatherType: WeatherType, firstChance: number): Effect {
  const use = WEATHER_USES[weatherType];
  if (!use) {
    return {};
  }
  const opponent = target === boss ? boss.getOpponents()[0] : target;
  const isStronger = boss
    .getMoveset()
    .map(move => move.getMove())
    .some(({ category, type }) => category !== MoveCategory.STATUS && type === use.strongType);
  const isHarmful = use.unharmedTypes && !use.unharmedTypes.some(type => opponent.isOfType(type));
  return {
    dealtFactor: isStronger ? 1.4 : 1,
    firstChance: hasDormantAbility(boss, use.speedAbility) ? Math.max(firstChance, 0.9) : firstChance,
    foeResidual: isHarmful ? 1 / 16 : 0,
  };
}

function getAilment(
  boss: EnemyPokemon,
  target: Pokemon,
  move: Move,
  effect: StatusEffect,
  { firstChance, style }: Situation,
): Prospect | number {
  if (target.status || !target.canSetStatus(effect, true, false, boss) || isBehindSubstitute(boss, target, move)) {
    return -20;
  }
  // It stays after a switch, so it is worth something even if the duel ends here.
  const payoff = LASTING_VALUE * target.getHpRatio() + getBias(style.status);
  switch (effect) {
    case StatusEffect.TOXIC:
      return { payoff, effect: { isFading: true } };
    case StatusEffect.PARALYSIS:
      return { payoff, effect: { takenFactor: 0.8, firstChance: Math.max(firstChance, 0.9) } };
    case StatusEffect.BURN:
      return { payoff, effect: { foeResidual: 1 / 16, takenFactor: isPhysicalAttacker(target) ? 0.55 : 0.95 } };
    case StatusEffect.SLEEP:
      return { payoff, effect: { foeIdle: 2 } };
    default:
      return { payoff, effect: { foeResidual: 1 / 8 } };
  }
}

/** Goes by the species, which is all that a boss can know. */
function isPhysicalAttacker(pokemon: Pokemon): boolean {
  const { baseStats } = pokemon.getSpeciesForm(true);
  return baseStats[Stat.ATK] >= baseStats[Stat.SPATK];
}

const isBehindSubstitute = (boss: EnemyPokemon, target: Pokemon, move: Move) => move.hitsSubstitute(boss, target);

function getFieldValue(
  boss: EnemyPokemon,
  target: Pokemon,
  move: Move,
  { firstChance, style, isFree }: Situation,
): Prospect | number | undefined {
  const ownBench = countBench(boss);
  const isPhysical = isPhysicalAttacker(boss.getOpponents()[0]);
  switch (move.id) {
    case MoveId.LEECH_SEED:
      return isBehindSubstitute(boss, target, move)
        ? -20
        : { payoff: getBias(style.stall), effect: { foeResidual: 1 / 8, isDrain: true } };
    case MoveId.STRENGTH_SAP: {
      if (boss.getHpRatio() > MAX_HP_TO_HEAL) {
        return 0;
      }
      const heal = Math.min(1, target.getEffectiveStat(Stat.ATK) / boss.getMaxHp());
      const takenFactor = isPhysicalAttacker(target) ? 0.7 : 1;
      return { payoff: getBias(style.stall), effect: { heal, takenFactor } };
    }
    case MoveId.SUBSTITUTE:
      return boss.getHpRatio() < MIN_HP_FOR_DECOY ? -20 : { payoff: 0, effect: { cost: 0.25, shield: 0.25 } };
    case MoveId.ENCORE: {
      const [last] = target.getLastXMoves(1);
      const isStuck = !isFree && last && allMoves[last.move]?.category === MoveCategory.STATUS;
      return isStuck ? { payoff: 0, effect: { foeIdle: 3 } } : -20;
    }
    case MoveId.REFLECT:
      return { payoff: (10 + 8 * ownBench) * (isPhysical ? 1 : 0.5) * style.hazards };
    case MoveId.LIGHT_SCREEN:
      return { payoff: (10 + 8 * ownBench) * (isPhysical ? 0.5 : 1) * style.hazards };
    case MoveId.AURORA_VEIL:
      return { payoff: (15 + 10 * ownBench) * style.hazards };
    case MoveId.TRICK_ROOM:
      // Using it again would end it.
      return globalScene.arena.getTag(ArenaTagType.TRICK_ROOM) ? -50 : spendTurn(70 * (0.5 - firstChance));
    case MoveId.TAILWIND:
      return spendTurn(35 * (1 - firstChance));
    case MoveId.TAUNT: {
      const isPassive = [...target.waveData.movesShown].some(id => allMoves[id].category === MoveCategory.STATUS);
      return target.getTag(BattlerTagType.TAUNT) ? -20 : { payoff: isPassive ? 30 : 8 };
    }
    case MoveId.HAZE:
      return spendTurn(
        14 * (boss.getOpponents().reduce((sum, foe) => sum + countBoosts(foe), 0) - countBoosts(boss)) - 5,
      );
    case MoveId.ROAR:
    case MoveId.WHIRLWIND:
      return countBench(target) === 0
        ? -50
        : spendTurn(12 * (countHazards(getOtherSide(boss)) + countBoosts(target)) - 5);
    case MoveId.DEFOG:
      return spendTurn(
        8 * (countHazards(getSide(boss)) * ownBench - countHazards(getOtherSide(boss)) * countBench(target)) - 5,
      );
    default:
      return;
  }
}
