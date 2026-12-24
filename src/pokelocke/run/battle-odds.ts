/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveCategory } from "#enums/move-category";
import type { PokemonType } from "#enums/pokemon-type";
import { type EffectiveStat, type PermanentStat, Stat } from "#enums/stat";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { getJudgement } from "#pokelocke/run/judgement";

/**
 * What a boss can reason out about a Pokemon whose IVs and nature it does not know.
 * Every chance here goes through the full range of both, and through every damage roll.
 * The damage itself is an estimate, which may be off (`judgement.ts`).
 * Call these inside `withVisibleInfo`, which sets the player's stats to the average that the ranges build on.
 */

/** From the worst to the best possible IV. */
const IVS = [0, 4, 9, 13, 18, 22, 27, 31];
/** What a nature does to one stat, and how many of the 25 natures do so. */
const NATURES = [
  [0.9, 4],
  [1, 17],
  [1.1, 4],
] as const;
/** Damage varies between 85% and 100%. */
const ROLLS = Array.from({ length: 16 }, (_, i) => 0.85 + i / 100);

/** A possible value of a stat relative to the average one, and its probability. */
type Spread = [factor: number, chance: number][];

const CERTAIN: Spread = [[1, 1]];

function getSpread(pokemon: Pokemon, stat: PermanentStat): Spread {
  const base = 2 * pokemon.getSpeciesForm(true).baseStats[stat];
  const average = pokemon.getStat(stat);
  if (stat === Stat.HP) {
    return IVS.map(iv => [
      average === 1 ? 1 : (Math.floor(((base + iv) * pokemon.level) / 100) + pokemon.level + 10) / average,
      1 / IVS.length,
    ]);
  }
  return IVS.flatMap(iv =>
    NATURES.map(([nature, count]): [number, number] => [
      ((Math.floor(((base + iv) * pokemon.level) / 100) + 5) * nature) / average,
      count / 25 / IVS.length,
    ]),
  );
}

/** The chance that `highest`, scaled by `power`, takes at least `hp`, scaled by `bulk`. */
function getChance(highest: number, hp: number, power: Spread, bulk: Spread): number {
  let total = 0;
  for (const [powerFactor, powerChance] of power) {
    for (const [bulkFactor, bulkChance] of bulk) {
      const needed = (hp * bulkFactor) / (highest * powerFactor);
      total += powerChance * bulkChance * (ROLLS.filter(roll => roll >= needed).length / ROLLS.length);
    }
  }
  return Math.min(1, total);
}

/** The chance that an attack of the boss knocks out the target, given its highest damage against average stats. */
export function getKnockoutChance(
  boss: EnemyPokemon,
  target: Pokemon,
  move: Move,
  highest: number,
  hp = target.hp,
): number {
  if (highest <= 0) {
    return 0;
  }
  if (move.hasAttr("OneHitKOAttr")) {
    return 1;
  }
  const isPhysical = boss.getMoveCategory(target, move) === MoveCategory.PHYSICAL;
  const weakness: Spread = move.hasAttr("FixedDamageAttr")
    ? CERTAIN
    : getSpread(target, isPhysical ? Stat.DEF : Stat.SPDEF).map(([factor, chance]) => [1 / factor, chance]);
  return getChance(highest, hp, weakness, getSpread(target, Stat.HP));
}

/** The chance to act before the opponent if both use moves of the same priority. */
export function getFirstStrikeChance(boss: EnemyPokemon, opponent: Pokemon): number {
  const own = boss.getEffectiveStat(Stat.SPD, opponent);
  const other = opponent.getEffectiveStat(Stat.SPD, boss);
  let faster = 0;
  for (const [factor, chance] of getSpread(opponent, Stat.SPD)) {
    const speed = Math.floor(other * factor);
    faster += own > speed ? chance : own === speed ? chance / 2 : 0;
  }
  return globalScene.arena.getTag(ArenaTagType.TRICK_ROOM) ? 1 - faster : faster;
}

export interface Danger {
  /** The share of the remaining HP that the worst likely attack takes. 1 or more is a knockout. */
  share: number;
  /** The chance that the worst likely attack knocks out. */
  faintChance: number;
}

/**
 * How badly the opponent's next attack may go.
 * @param damageTaken - Damage to count as already dealt, such as a hit taken while switching in
 */
export function getDanger(boss: EnemyPokemon, opponent: Pokemon, damageTaken = 0): Danger {
  const hp = boss.hp - damageTaken;
  if (hp <= 0) {
    return { share: 1, faintChance: 1 };
  }
  const danger: Danger = { share: 0, faintChance: 0 };
  for (const { move, scale, isShown } of getLikelyAttacks(opponent)) {
    const highest =
      scale
      * boss.getAttackDamage({ source: opponent, move, simulated: true }).damage
      * getJudgement(boss, opponent, false, move);
    if (highest <= 0) {
      continue;
    }
    const stat: EffectiveStat = opponent.getMoveCategory(boss, move) === MoveCategory.PHYSICAL ? Stat.ATK : Stat.SPATK;
    const power = move.hasAttr("FixedDamageAttr") ? CERTAIN : getSpread(opponent, stat);
    const accuracy = isShown && move.accuracy > 0 ? move.accuracy / 100 : 1;
    danger.share = Math.max(danger.share, highest / hp);
    danger.faintChance = Math.max(danger.faintChance, accuracy * getChance(highest, hp, power, CERTAIN));
  }
  return danger;
}

/**
 * How badly the next turn may go. Two opponents may both go for this Pokemon, or for its partner:
 * each of the four combinations counts as equally likely.
 */
export function getPressure(boss: EnemyPokemon, opponents: readonly Pokemon[], damageTaken = 0): Danger {
  const dangers = opponents.map(opponent => getDanger(boss, opponent, damageTaken));
  if (dangers.length < 2) {
    return dangers[0] ?? { share: 0, faintChance: 0 };
  }
  const [a, b] = dangers;
  const eitherFaints = 1 - (1 - a.faintChance) * (1 - b.faintChance);
  // Two attacks can add up to a knockout that neither manages alone.
  const bothFaint = Math.max(eitherFaints, a.share + b.share >= 1.1 ? 0.9 : 0);
  return { share: (a.share + b.share) / 2, faintChance: (a.faintChance + b.faintChance + bothFaint) / 4 };
}

interface LikelyAttack {
  move: Move;
  /** Turns the damage of `move` into that of the assumed power. */
  scale: number;
  isShown: boolean;
}

/** The attacks the opponent has shown, and while it may hide more, a solid one of each of its types. */
function getLikelyAttacks(opponent: Pokemon): LikelyAttack[] {
  const shown = opponent.waveData.movesShown;
  const attacks = [...shown]
    .map(moveId => allMoves[moveId])
    .filter(move => move.category !== MoveCategory.STATUS)
    .map((move): LikelyAttack => ({ move, scale: 1, isShown: true }));

  if (shown.size < 4) {
    const power = getAssumedPower(opponent.level);
    for (const type of opponent.getTypes(true)) {
      for (const move of getTypicalAttacks(type)) {
        attacks.push({ move, scale: power / move.power, isShown: false });
      }
    }
  }
  return attacks;
}

/** Early on, nobody has strong moves yet. */
function getAssumedPower(level: number): number {
  return level < 20 ? 50 : level < 32 ? 65 : 80;
}

const typicalAttacks = new Map<PokemonType, Move[]>();

/** A plain physical and a plain special attack of a type, to stand in for moves not shown yet. */
function getTypicalAttacks(type: PokemonType): Move[] {
  let found = typicalAttacks.get(type);
  if (!found) {
    found = [MoveCategory.PHYSICAL, MoveCategory.SPECIAL].flatMap(category =>
      allMoves
        .filter(
          move =>
            move.type === type
            && move.category === category
            && move.power >= 40
            && move.power <= 100
            && move.priority === 0
            && !move.isChargingMove()
            && !move.hasAttr("VariablePowerAttr")
            && !move.hasAttr("MultiHitAttr"),
        )
        .sort((a, b) => a.attrs.length - b.attrs.length || Math.abs(a.power - 80) - Math.abs(b.power - 80))
        .slice(0, 1),
    );
    typicalAttacks.set(type, found);
  }
  return found;
}
