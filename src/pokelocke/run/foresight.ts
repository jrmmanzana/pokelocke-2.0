/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * How bosses think further than the next hit. They play the next turns out in their head, once attacking all the way
 * and once with something else first, and compare. That tells what a turn without an attack really costs:
 * a lot for somebody about to faint, and next to nothing for somebody who can take a few more hits.
 * This is only the arithmetic. `boss-strategy.ts` knows what each move does, `boss-moves.ts` sets up the duel.
 */

/** How many turns a boss plays out. */
const TURNS = 8;
/** How much each turn counts compared to the one before. The player may switch, or have something else in store. */
const PATIENCE = 0.85;
/** How often the player gets a Pokemon out that was about to be knocked out, if it is given the time. */
const ESCAPE_CHANCE = 0.6;
/** How much better than attacking something has to be. In doubt, a hit is a hit. */
const MARGIN = 5;
/** What a knockout is worth on top of the damage. */
export const KO_BONUS = 60;

/** Two Pokemon in front of each other. HP and damage are in points, or anything else as long as it is the same. */
export interface Duel {
  hp: number;
  maxHp: number;
  foeHp: number;
  foeMaxHp: number;
  /** The damage of the best attack on an average turn. */
  dealt: number;
  /** The damage that the opponent is expected to do each turn. */
  taken: number;
  firstChance: number;
  /** The share of their full HP that either loses at the end of a turn. */
  residual: number;
  foeResidual: number;
  /** Whether the opponent is badly poisoned already, so that it gets worse every turn. */
  isFoeFading?: boolean;
  /** Whether the opponent spends the first turn on switching. */
  isFree?: boolean;
  /** How much the boss minds losing HP. */
  caution: number;
}

/** What a move changes about a duel. Shares are of full HP. */
export interface Effect {
  heal?: number;
  cost?: number;
  /** How much a decoy can take. The last hit on it does not go through. */
  shield?: number;
  /** Damage at the end of every turn, on top of what there is. */
  foeResidual?: number;
  /** Bad poison starts low and gets worse. */
  isFading?: boolean;
  /** Whether the user gets what the opponent loses that way. */
  isDrain?: boolean;
  dealtFactor?: number;
  takenFactor?: number;
  firstChance?: number;
  /** How many turns the opponent, or the user, cannot attack. */
  foeIdle?: number;
  idle?: number;
}

export interface Prospect {
  /** What it is worth beyond this duel. */
  payoff: number;
  effect?: Effect;
  hitChance?: number;
}

/** The chance that a hit of this expected damage knocks out. */
const getKoChance = (damage: number, hp: number) =>
  damage <= 0 ? 0 : Math.min(1, Math.max(0, (damage / hp - 0.85) / 0.2));

interface Outcome {
  value: number;
  /** The chance that the first action gets carried out. */
  actChance: number;
}

/**
 * Play a duel out.
 * @param effect - What the boss does instead of attacking on the first turn. Without it, it attacks every turn.
 */
export function playOut(duel: Duel, effect?: Effect, hasPriority = false): Outcome {
  const { maxHp, foeMaxHp, caution } = duel;
  let { hp, foeHp, firstChance, foeResidual } = duel;
  let shield = 0;
  let foeIdle = 0;
  let idle = 0;
  let dealtFactor = 1;
  let takenFactor = 1;
  /** How many turns bad poison is ahead of where it started, if there is any. */
  let fading: number | null = duel.isFoeFading ? 0 : null;
  let drain = 0;
  let value = 0;
  let actChance = 1;
  /** The chance that both are still there, times how much the turn counts. */
  let weight = 1;
  /** The chance that whoever could have been knocked out on the first turn is still there for it. */
  const stayChance = effect && !duel.isFree ? 1 - ESCAPE_CHANCE * getKoChance(duel.dealt, duel.foeHp) : 1;

  const lose = (damage: number) => {
    const lost = Math.min(damage, hp);
    value -= (100 * caution * weight * lost) / maxHp;
    hp -= lost;
  };
  const deal = (damage: number) => {
    const lost = Math.min(damage, foeHp);
    value += (100 * stayChance * weight * lost) / duel.foeHp;
    foeHp -= lost;
  };
  const apply = (change: Effect) => {
    const healed = Math.min(maxHp - hp, (change.heal ?? 0) * maxHp);
    value += (100 * caution * weight * healed) / maxHp;
    hp += healed;
    lose((change.cost ?? 0) * maxHp);
    shield = (change.shield ?? 0) * maxHp;
    foeResidual += change.foeResidual ?? 0;
    fading = change.isFading ? 1 : fading;
    drain = change.isDrain ? (change.foeResidual ?? 0) : 0;
    dealtFactor = change.dealtFactor ?? 1;
    takenFactor = change.takenFactor ?? 1;
    firstChance = change.firstChance ?? firstChance;
    foeIdle = change.foeIdle ?? 0;
    idle = change.idle ?? 0;
  };

  for (let turn = 0; turn < TURNS && weight > 0.01; turn++) {
    const isActing = turn === 0 && effect !== undefined;
    const first = isActing && hasPriority ? 1 : firstChance;
    const isEarly = first >= 0.5 || (turn === 0 && !!duel.isFree);
    if (isActing && isEarly) {
      apply(effect);
    }

    let taken = foeIdle > 0 || (turn === 0 && duel.isFree) ? 0 : duel.taken * takenFactor;
    if (shield > 0) {
      shield -= taken;
      taken = 0;
    }
    const dealt = isActing || idle > 0 ? 0 : duel.dealt * dealtFactor;
    const koChance = getKoChance(dealt, foeHp);
    const faintChance = getKoChance(taken, hp);
    const act = 1 - (1 - first) * faintChance;
    const foeAct = 1 - first * koChance;
    if (turn === 0) {
      actChance = act;
    }
    deal(dealt * act);
    lose(taken * foeAct);
    value += KO_BONUS * stayChance * weight * koChance * act;
    weight *= (1 - koChance * act) * (1 - faintChance * foeAct);
    // Whoever is down to nothing on average has been counted as fainted, for the most part.
    hp = Math.max(hp, 0.01 * maxHp);
    foeHp = Math.max(foeHp, 0.01 * foeMaxHp);
    if (isActing && !isEarly) {
      apply(effect);
    } else {
      foeIdle--;
      idle -= isActing ? 0 : 1;
    }
    const drained = Math.min(foeHp, (foeResidual + (fading ?? 0) / 16) * foeMaxHp);
    if (drained >= foeHp) {
      value += KO_BONUS * stayChance * weight;
    }
    deal(drained);
    if (foeHp <= 0) {
      break;
    }
    fading = fading === null ? null : fading + 1;
    lose(duel.residual * maxHp);
    const gained = Math.min(maxHp - hp, drain * foeMaxHp);
    value += (100 * caution * weight * gained) / maxHp;
    hp += gained;
    if (hp <= 0) {
      break;
    }
    weight *= PATIENCE;
  }
  return { value, actChance };
}

/** Values something that is not an attack on the same scale as the attacks. */
export type Plan = (prospect: Prospect, hasPriority: boolean) => number;

/**
 * @param attackValue - What the best attack is worth. Everything else is worth that much more or less.
 */
export function createPlan(duel: Duel, attackValue: number): Plan {
  const attacking = playOut(duel).value;
  return ({ payoff, effect = {}, hitChance = 1 }, hasPriority) => {
    const success = playOut(duel, effect, hasPriority);
    const failure = hitChance < 1 ? playOut(duel, {}, hasPriority).value : 0;
    const value = hitChance * (success.value + payoff * success.actChance) + (1 - hitChance) * failure;
    return attackValue + value - attacking - MARGIN;
  };
}
