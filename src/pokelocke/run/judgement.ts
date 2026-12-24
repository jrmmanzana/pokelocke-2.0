/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Battle } from "#app/battle";
import { globalScene } from "#app/global-scene";
import type { MoveCategory } from "#enums/move-category";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { isBossBattle } from "#pokelocke/run/enemy-tactics";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { withVisibleInfo } from "#pokelocke/run/visible-info";

/**
 * Bosses do not calculate damage, they estimate it, like a human would.
 * Before two Pokemon have traded hits, a boss misjudges the damage between them by a fixed amount, and sticks with it.
 * It is the same for every move, so the boss still knows which one is best. What it gets wrong are the close calls.
 * Once it sees real damage, it goes by that instead, which also gives away a Choice Band or a helpful nature.
 */

/** The standard deviation of the misjudgement without a badge, and with all eight. */
export const TYPICAL_ERROR = { worst: 0.18, best: 0.05 };
/** The damage of an average roll, relative to the best one. */
const AVERAGE_ROLL = 0.925;

/** The damage of these does not depend on how strong or sturdy anybody is, or is different every time. */
const TELLS_NOTHING = ["FixedDamageAttr", "OneHitKOAttr", "MagnitudePowerAttr", "PresentPowerAttr"] as const;

/** Damage seen, relative to what the boss would have expected. */
const sightings = new WeakMap<Battle, Map<string, number[]>>();

export function getTypicalError(badges: number): number {
  const { worst, best } = TYPICAL_ERROR;
  return best + (worst - best) * Math.max(0, 1 - badges / 8);
}

/** @param isAttacking - Whether it is about hits that the player's Pokemon takes, rather than hits that it deals */
function getSightings(foe: Pokemon, isAttacking: boolean, category: MoveCategory): number[] {
  let known = sightings.get(globalScene.currentBattle);
  if (!known) {
    known = new Map();
    sightings.set(globalScene.currentBattle, known);
  }
  // An ability that has shown itself is part of the estimate from then on, so what was seen before no longer fits.
  const key = [foe.id, isAttacking, category, foe.waveData.abilityRevealed].join();
  const found = known.get(key) ?? [];
  known.set(key, found);
  return found;
}

/**
 * How far off a boss is about the damage between one of its Pokemon and one of the player's.
 * @returns A factor for the damage; 1 is spot on
 */
export function getJudgement(boss: Pokemon, foe: Pokemon, isAttacking: boolean, move: Move): number {
  // The player's side is only ever played by the simulated runs.
  if (!boss.isEnemy() || !foe.isPlayer() || !globalScene.pokelocke) {
    return 1;
  }
  if (move.hasAttr("FixedDamageAttr") || move.hasAttr("OneHitKOAttr")) {
    return 1;
  }
  const category = isAttacking ? boss.getMoveCategory(foe, move) : foe.getMoveCategory(boss, move);
  const seen = getSightings(foe, isAttacking, category);
  if (seen.length > 0) {
    return seen.reduce((a, b) => a + b, 0) / seen.length;
  }
  const { runSeed, badges } = globalScene.pokelocke;
  const picker = new SeededPicker(
    [runSeed, globalScene.currentBattle.waveIndex, boss.id, foe.id, isAttacking].join("-"),
  );
  // Three dice make small mistakes common and large ones rare; their standard deviation is 1.
  const luck = [0, 0, 0].reduce(total => total + picker.nextInt(1001) / 500 - 1, 0);
  return 1 + getTypicalError(badges) * luck;
}

/**
 * Prepare a boss to learn from a hit. Call this right before the damage is dealt.
 * @returns What to call with the damage dealt, or `null` if there is nothing to learn
 */
export function watchHit(
  user: Pokemon,
  target: Pokemon,
  move: Move,
  isCritical: boolean,
): ((damage: number) => void) | null {
  if (user.isPlayer() === target.isPlayer() || !isBossBattle()) {
    return null;
  }
  if (TELLS_NOTHING.some(attr => move.hasAttr(attr))) {
    return null;
  }
  const [boss, foe] = target.isPlayer() ? [user, target] : [target, user];
  const isAttacking = boss === user;
  const category = user.getMoveCategory(target, move);
  const [expected, visibleHp] = withVisibleInfo(() => [
    AVERAGE_ROLL * target.getAttackDamage({ source: user, move, isCritical, simulated: true }).damage,
    target.getMaxHp(),
  ]);
  if (expected <= 0) {
    return null;
  }
  const maxHp = target.getMaxHp();
  return damage => {
    // A human sees how much of the HP bar is gone, not the number.
    const ratio = Math.min(3, Math.max(0.3, ((damage / maxHp) * visibleHp) / expected));
    // A knockout only tells that the damage was at least that high.
    if (target.hp > 0 || ratio > getJudgement(boss, foe, isAttacking, move)) {
      getSightings(foe, isAttacking, category).push(ratio);
    }
  };
}
