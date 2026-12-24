/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * How bosses guess whether the player is about to switch, and what they make of the guess.
 * This is only the arithmetic. `boss-moves.ts` finds out what goes into it, from what a human opponent could see.
 */

export interface Reader {
  name: string;
  /** How much of a guess reaches the decision. Nothing for those who never predict. */
  trust: number;
  /** Bold readers act as if a switch was likelier than it is, careful ones as if it was less likely. */
  nerve: number;
  /** How far they spare the Pokemon that does best against the rest of the player's team. */
  lookahead: number;
  /** How hard it is to pass up a knockout on a weakened Pokemon, even if it may be bait. */
  greed: number;
}

export const READERS = {
  /** Always goes for the obvious move. */
  straightforward: { name: "straightforward", trust: 0, nerve: 0, lookahead: 0, greed: 1 },
  /** Only acts on a guess that is close to certain. */
  careful: { name: "careful", trust: 1, nerve: -1.1, lookahead: 1, greed: 0.9 },
  even: { name: "even", trust: 1, nerve: 0, lookahead: 0.7, greed: 0.7 },
  /** Loves to call a switch, and can be punished for it by staying in. */
  hard: { name: "hard", trust: 1, nerve: 0.8, lookahead: 0.7, greed: 0.25 },
} as const satisfies Record<string, Reader>;

export interface PlayerSituation {
  /** The chance that the player's Pokemon faints this turn if it stays. */
  peril: number;
  /** The chance that it knocks out the boss's Pokemon instead. */
  counter: number;
  hpRatio: number;
  /** The share of its HP that the best replacement keeps when it takes the hit. */
  relief: number;
  /** Raised minus lowered stat stages, which a switch would undo. */
  boosts: number;
}

const toChance = (score: number) => 1 / (1 + Math.exp(-score));

/**
 * The chance that the player switches.
 * Fainting is for good, so even a weakened Pokemon is rarely sacrificed, but it takes somebody who can come in instead.
 */
export function getSwitchChance({ peril, counter, hpRatio, relief, boosts }: PlayerSituation): number {
  const need = peril * (0.5 + 0.5 * hpRatio) * (0.1 + 0.9 * relief);
  return toChance(5 * need - 2.2 - 3 * counter - 0.5 * boosts);
}

/** Anybody may switch at any time. Below this, there is no reason to expect it. */
const MIN_CHANCE = 0.25;

/**
 * How likely a boss treats the switch as being.
 * @param mood - From -1 to 1: the same boss does not make the same call every time
 */
export function getBelief(chance: number, { trust, nerve }: Reader, mood: number): number {
  if (trust === 0 || chance < MIN_CHANCE) {
    return 0;
  }
  const odds = Math.log(chance / (1 - Math.min(0.99, chance)));
  return trust * toChance(odds + nerve + 0.6 * mood);
}

/**
 * What is left of a guess when there is an easy knockout to be had. The weaker the Pokemon in front, the more tempting,
 * so the player can send it in as bait and bring in somebody else for the hit.
 */
export function getResistance({ greed }: Reader, koChance: number, hpRatio: number): number {
  return 1 - greed * koChance * (1 - hpRatio);
}

/** How often each of the replacements comes in: the better they take the hit, the more often. */
export function getEntryChances(reliefs: readonly number[]): number[] {
  const weights = reliefs.map(relief => Math.exp(4 * relief));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map(weight => weight / total);
}
