/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { ArenaTagType } from "#enums/arena-tag-type";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import { applyMoveChargeAttrs } from "#moves/apply-attrs";
import { Move } from "#moves/move";
import { getMoveTargets } from "#moves/move-utils";
import type { PokemonMove } from "#moves/pokemon-move";
import type { TurnMove } from "#types/turn-move";
import { BooleanHolder } from "#utils/common";

/**
 * How bosses choose a move: they forecast every option and always take the best one.
 * Values are roughly "percent of the target's remaining HP", with a large bonus for a knockout.
 * Call this inside `withVisibleInfo`, so that the forecast rests on what the boss can know.
 */

const KO_BONUS = 60;
/** The power assumed for attacks the player's Pokemon has not shown yet. */
const ASSUMED_POWER = 80;

/** Moves that only work against certain actions or items, and how often a boss trusts them to. */
const GAMBLES: Readonly<Partial<Record<MoveId, number>>> = {
  [MoveId.SUCKER_PUNCH]: 0.7,
  [MoveId.THUNDERCLAP]: 0.7,
  [MoveId.UPPER_HAND]: 0.2,
  [MoveId.POLTERGEIST]: 0.8,
};

interface Outlook {
  /** The share of the boss's remaining HP it may lose this turn; 1 or more is a knockout. */
  threat: number;
  /** Whether it may well faint before it gets to act. */
  tooSlow: boolean;
}

interface Option {
  moveId: MoveId;
  targets: BattlerIndex[];
  value: number;
}

export function pickBestMove(boss: EnemyPokemon, movePool: readonly PokemonMove[]): TurnMove {
  const wasTerastallized = boss.isTerastallized;
  // Terastallizing happens before the move, so count on it already.
  boss.isTerastallized ||= !!globalScene.currentBattle.trainer?.shouldTera(boss);
  try {
    const options = movePool.flatMap(move => getOptions(boss, move.getMove()));
    console.log("Boss options:", options.map(o => `${allMoves[o.moveId].name} ${Math.round(o.value)}`).join(", "));
    const best = options.reduce((a, b) => (b.value > a.value ? b : a));
    return { move: best.moveId, targets: best.targets, useMode: MoveUseMode.NORMAL };
  } finally {
    boss.isTerastallized = wasTerastallized;
  }
}

function getOptions(boss: EnemyPokemon, move: Move): Option[] {
  const { targets, multiple } = getMoveTargets(boss, move.id);
  const field = globalScene.getField();
  // Counter and the like have no target yet, and only pay off if the player attacks the right way.
  if (targets.length === 0 || targets[0] === BattlerIndex.ATTACKER) {
    return [{ moveId: move.id, targets, value: targets.length === 0 ? -100 : 10 }];
  }
  if (multiple) {
    const values = targets.map(index => getValue(boss, field[index], move));
    // Field-wide status moves list both sides; their effect is scored once.
    const value = move.category === MoveCategory.STATUS ? Math.max(...values) : values.reduce((a, b) => a + b, 0);
    return [{ moveId: move.id, targets, value }];
  }
  return targets.map(index => ({ moveId: move.id, targets: [index], value: getValue(boss, field[index], move) }));
}

function getValue(boss: EnemyPokemon, target: Pokemon, move: Move): number {
  const gamble = GAMBLES[move.id];
  if (move.name.endsWith(" (N)") || (gamble === undefined && !move.applyConditions(boss, target, -1))) {
    return -100;
  }

  const outlook = getOutlook(boss);
  const isAttack = move.is("AttackMove");
  let value = isAttack ? getAttackValue(boss, target, move) : getStatusValue(boss, target, move, outlook);
  if (value > 0) {
    value *= getHitChance(boss, target, move) * (gamble ?? 1);
    if (outlook.tooSlow && move.getPriority(boss) <= 0) {
      value *= isAttack ? 0.35 : 0.1;
    }
    if (boss.status?.effect === StatusEffect.SLEEP && !move.hasAttr("BypassSleepAttr")) {
      value *= 0.3;
    }
  }
  // Hitting its own partner is as bad as hitting the player is good.
  return isAttack && target.isEnemy() && target !== boss ? -value : value;
}

function getHitChance(boss: EnemyPokemon, target: Pokemon, move: Move): number {
  if (target === boss) {
    return 1;
  }
  const accuracy = move.calculateBattleAccuracy(boss, target, true);
  return accuracy < 0 ? 1 : Math.min(1, (accuracy * boss.getAccuracyMultiplier(target, move)) / 100);
}

function getAttackValue(boss: EnemyPokemon, target: Pokemon, move: Move): number {
  const { damage } = target.getAttackDamage({
    source: boss,
    move,
    isCritical: move.hasAttr("CritOnlyAttr") || !!boss.getTag(BattlerTagType.ALWAYS_CRIT),
    simulated: true,
  });
  if (damage <= 0) {
    return -50;
  }

  const highest = damage * getHitCount(boss, move);
  // Damage varies between 85% and 100% of the forecast.
  const koChance = Math.min(1, Math.max(0, (highest - target.hp) / (0.15 * highest)));
  let value = Math.min(1, (0.925 * highest) / target.hp) * 100 + koChance * KO_BONUS;

  if (move.isChargingMove()) {
    const isInstant = new BooleanHolder(false);
    applyMoveChargeAttrs("InstantChargeAttr", boss, null, move, isInstant);
    value *= isInstant.value ? 1 : 0.5;
  }
  if (move.hasAttr("RechargeAttr")) {
    value *= 0.55 + 0.3 * koChance;
  }
  if (move.hasAttr("DelayedAttackAttr")) {
    value *= 0.4;
  }
  if (move.hasAttr("SacrificialAttr") || move.hasAttr("SacrificialAttrOnHit")) {
    value -= 80 * boss.getHpRatio();
  }
  return value + 0.6 * getEffectScore(boss, target, move, 1 - koChance);
}

function getHitCount(boss: EnemyPokemon, move: Move): number {
  const [multiHit] = move.getAttrs("MultiHitAttr");
  if (!multiHit) {
    return 1;
  }
  const hits = multiHit.calculateExpectedHitCount(move, {
    ignoreAcc: true,
    maxMultiHit: boss.hasAbility(AbilityId.SKILL_LINK),
  });
  // Triple Kick and Triple Axel start weak and average twice their first hit.
  return move.hasAttr("MultiHitPowerIncrementAttr") ? hits * 2 : hits;
}

/** The engine's own score for everything a move does besides damage, seen from the boss's side. */
function getEffectScore(boss: EnemyPokemon, target: Pokemon, move: Move, targetWeight = 1): number {
  const side = target.isPlayer() ? -1 : 1;
  const score =
    move.getUserBenefitScore(boss, target, move)
    + side * targetWeight * Move.prototype.getTargetBenefitScore.call(move, boss, target, move);
  return Number.isNaN(score) ? 0 : Math.min(20, Math.max(-20, score));
}

function getStatusValue(boss: EnemyPokemon, target: Pokemon, move: Move, { threat }: Outlook): number {
  if (move.hasAttr("HealAttr") && target === boss) {
    const healed = Math.min(0.5, 1 - boss.getHpRatio());
    // Healing less than the next attack takes only delays the end.
    const isWorthIt = threat * boss.getHpRatio() < 0.45;
    return healed * (isWorthIt ? 90 : 30) * (move.id === MoveId.REST ? 0.6 : 1);
  }

  const score = getEffectScore(boss, target, move);
  if (score <= 0) {
    return score;
  }
  const boosts = move.getAttrs("StatStageChangeAttr").filter(attr => attr.selfTarget && attr.stages > 0);
  if (boosts.length > 0) {
    const isBoosted = boosts.some(attr => attr.stats.some(stat => boss.getStatStage(stat) >= 2));
    // Setting up pays off only with the time to use it.
    const isSafe = threat <= 0.35 && boss.getHpRatio() > 0.5;
    return isSafe && !isBoosted ? 30 + 6 * score : score;
  }
  return 5 * score * (1 - 0.7 * Math.min(1, threat));
}

function getOutlook(boss: EnemyPokemon): Outlook {
  let threat = 0;
  let tooSlow = false;
  for (const opponent of boss.getOpponents()) {
    const share = getExpectedDamage(boss, opponent) / boss.hp;
    threat += share;
    const isFaster = boss.getEffectiveStat(Stat.SPD, opponent) >= opponent.getEffectiveStat(Stat.SPD, boss);
    const isReversed = !!globalScene.arena.getTag(ArenaTagType.TRICK_ROOM);
    tooSlow ||= share >= 1 && isFaster === isReversed;
  }
  return { threat, tooSlow };
}

/** The strongest attack the opponent has shown, or a plausible one of its own type while it may hide more. */
function getExpectedDamage(boss: EnemyPokemon, opponent: Pokemon): number {
  const shown = new Set(opponent.getMoveHistory().map(({ move }) => move));
  shown.delete(MoveId.NONE);
  shown.delete(MoveId.STRUGGLE);
  const damages = [...shown]
    .map(moveId => allMoves[moveId])
    .filter(move => move.category !== MoveCategory.STATUS)
    .map(move => boss.getAttackDamage({ source: opponent, move, simulated: true }).damage);

  if (shown.size < 4) {
    const ratio = Math.max(
      opponent.getEffectiveStat(Stat.ATK, boss) / boss.getEffectiveStat(Stat.DEF, opponent),
      opponent.getEffectiveStat(Stat.SPATK, boss) / boss.getEffectiveStat(Stat.SPDEF, opponent),
    );
    const base = (((2 * opponent.level) / 5 + 2) * ASSUMED_POWER * ratio) / 50 + 2;
    for (const type of opponent.getTypes(true)) {
      damages.push(base * 1.5 * boss.getAttackTypeEffectiveness(type, { source: opponent }));
    }
  }
  return Math.max(0, ...damages);
}
