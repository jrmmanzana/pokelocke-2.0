/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { EntryHazardTag } from "#data/arena-tag";
import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { BATTLE_STATS } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import { applyMoveChargeAttrs } from "#moves/apply-attrs";
import { Move } from "#moves/move";
import { getMoveTargets } from "#moves/move-utils";
import type { PokemonMove } from "#moves/pokemon-move";
import { getFirstStrikeChance, getKnockoutChance, getPressure } from "#pokelocke/run/battle-odds";
import {
  getOwnParty,
  getProspect,
  getResidualDamage,
  getSetup,
  getSide,
  isProtection,
} from "#pokelocke/run/boss-strategy";
import { getBossTemper, getPlaystyle, getReader } from "#pokelocke/run/enemy-tactics";
import { createPlan, type Duel, KO_BONUS, type Plan } from "#pokelocke/run/foresight";
import { getJudgement } from "#pokelocke/run/judgement";
import { getBelief, getEntryChances, getResistance, getSwitchChance } from "#pokelocke/run/mind-games";
import { WEATHER_USES } from "#pokelocke/run/playstyles";
import { getKnownPlayerParty } from "#pokelocke/run/visible-info";
import type { TurnMove } from "#types/turn-move";
import { BooleanHolder } from "#utils/common";

/**
 * How bosses choose a move: they forecast every option, for the case that the player stays and for the case that the
 * player switches, and take the one that is best on average.
 * Values are roughly "percent of the target's remaining HP", with a large bonus for a knockout.
 * All of it also works for the player's Pokemon, which is how the simulated runs in `test/simulation` are played.
 * Call this inside `withVisibleInfo`, so that the forecast rests on what the boss can know.
 */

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
  /** The chance that it faints before it gets to act, unless its move has priority. */
  lateChance: number;
  /** The chance to act before everyone on the other side. */
  firstChance: number;
  opponents: readonly Pokemon[];
  /** Whether the opponent spends the turn on switching. */
  isFree?: boolean;
  /** Tells what moves are worth that pay off later. Without it, only attacks can be weighed. */
  plan?: Plan;
}

/** What the boss expects if the player switches. */
interface SwitchRead {
  /** How likely the boss treats a switch as being. */
  belief: number;
  /** Who may come in, and how often. */
  entries: Entry[];
  /** The chance that the boss's Pokemon faints if the opponent stays, and is not knocked out first. */
  danger: number;
  firstChance: number;
}

interface Entry {
  chance: number;
  outlook: Outlook;
  /** Whether it stands for all those the boss has not seen yet. The opponent in front takes their place. */
  isStranger: boolean;
}

interface Option {
  moveId: MoveId;
  targets: BattlerIndex[];
  value: number;
}

export function pickBestMove(boss: EnemyPokemon, movePool: readonly PokemonMove[]): TurnMove {
  const wasTerastallized = boss.isTerastallized;
  // Terastallizing happens before the move, so count on it already.
  boss.isTerastallized ||= boss.isEnemy() && !!globalScene.currentBattle.trainer?.shouldTera(boss);
  try {
    const outlook = getOutlook(boss);
    const read = readSwitch(boss, outlook);
    addPlans(boss, movePool, outlook, read);
    const options = movePool.flatMap(({ moveId }) => weighOptions(boss, allMoves[moveId], outlook, read));
    console.log("Boss options:", options.map(o => `${allMoves[o.moveId].name} ${Math.round(o.value)}`).join(", "));
    const best = options.reduce((a, b) => (b.value > a.value ? b : a));
    return { move: best.moveId, targets: best.targets, useMode: MoveUseMode.NORMAL };
  } finally {
    boss.isTerastallized = wasTerastallized;
  }
}

/** Look ahead, for the case that the opponent stays as well as for everybody who may come in instead. */
function addPlans(
  boss: EnemyPokemon,
  movePool: readonly PokemonMove[],
  outlook: Outlook,
  read: SwitchRead | null,
): void {
  const moves = movePool.map(({ moveId }) => allMoves[moveId]);
  const attacks = moves.filter(move => move.is("AttackMove"));
  if (attacks.length === moves.length) {
    return;
  }
  const getBest = (rate: (move: Move) => number) => Math.max(0, ...attacks.map(rate));
  const getBestOption = (move: Move, view: Outlook) =>
    Math.max(...getOptions(boss, move, view).map(({ value }) => value));

  const isThreatened = outlook.threat > 0;
  outlook.plan = createPlan(
    getDuel(boss, outlook, getBest(getDamagePerTurn.bind(null, boss, outlook.opponents))),
    getBest(move => getBestOption(move, outlook) + (read && isThreatened ? getSavedHp(boss, move, outlook, read) : 0)),
  );
  for (const { outlook: view, isStranger } of read?.entries ?? []) {
    const [newcomer] = view.opponents;
    view.plan = isStranger
      ? createPlan(
          {
            ...getDuel(boss, view, 0),
            foeHp: newcomer.getMaxHp(),
            dealt: (getBest(move => getValueOnStranger(boss, view, move)) / 100) * newcomer.getMaxHp(),
            taken: STRANGER_DAMAGE * boss.getMaxHp(),
            firstChance: 0.5,
            foeResidual: 0,
            isFoeFading: false,
          },
          getBest(move => getValueOnStranger(boss, view, move)),
        )
      : createPlan(
          {
            ...getDuel(boss, view, getBest(getDamagePerTurn.bind(null, boss, view.opponents))),
            taken: AVERAGE_DAMAGE * getPressure(boss, view.opponents).share * boss.hp,
            firstChance: getFirstStrikeChance(boss, newcomer),
          },
          getBest(move => getBestOption(move, view)),
        );
  }
}

/** What the opponent's worst attack does on average, compared to the most that it can do. */
const AVERAGE_DAMAGE = 0.925;
/** The share of its full HP that somebody the boss has not seen yet is taken to deal each turn. */
const STRANGER_DAMAGE = 0.35;

function getDuel(boss: EnemyPokemon, { opponents, threat, firstChance, isFree }: Outlook, dealt: number): Duel {
  const [opponent] = opponents;
  return {
    hp: boss.hp,
    maxHp: boss.getMaxHp(),
    foeHp: Math.max(1, opponent.hp),
    foeMaxHp: opponent.getMaxHp(),
    dealt,
    taken: AVERAGE_DAMAGE * threat * boss.hp,
    firstChance,
    residual: getResidualDamage(boss),
    foeResidual: getResidualDamage(opponent),
    isFoeFading: opponent.status?.effect === StatusEffect.TOXIC,
    isFree: !!isFree,
    caution: getAttitude(opponents).caution,
  };
}

/** The damage that an attack does on average if it is used again and again. */
function getDamagePerTurn(boss: EnemyPokemon, [opponent]: readonly Pokemon[], move: Move): number {
  if (GAMBLES[move.id] !== undefined || !move.applyConditions(boss, opponent, -1)) {
    return 0;
  }
  const slowness = move.isChargingMove() || move.hasAttr("RechargeAttr") ? 0.5 : 1;
  return 0.925 * slowness * getHitChance(boss, opponent, move) * getHighestDamage(boss, opponent, move);
}

/** The options that a move gives, valued for both of what the player may do. */
function weighOptions(boss: EnemyPokemon, move: Move, outlook: Outlook, read: SwitchRead | null): Option[] {
  const options = getOptions(boss, move, outlook);
  if (!read) {
    return options;
  }
  const { belief, entries } = read;
  const ifSwitched = entries.map(({ outlook: view, chance, isStranger }) => ({
    chance,
    values: isStranger ? null : getOptions(boss, move, view),
    average: isStranger ? getValueOnStranger(boss, view, move) : 0,
  }));
  const saved = getSavedHp(boss, move, outlook, read);
  return options.map((option, index) => {
    const onSwitch = ifSwitched.reduce(
      (total, { chance, values, average }) => total + chance * (values?.[index].value ?? average),
      0,
    );
    return { ...option, value: (1 - belief) * (option.value + saved) + belief * onSwitch };
  });
}

/** Whoever stays in and does not faint hits back, which can cost more than the damage was worth. */
function getSavedHp(boss: EnemyPokemon, move: Move, { opponents }: Outlook, { danger, firstChance }: SwitchRead) {
  if (!move.is("AttackMove")) {
    return 0;
  }
  const [opponent] = opponents;
  const koChance =
    getHitChance(boss, opponent, move)
    * getKnockoutChance(boss, opponent, move, getHighestDamage(boss, opponent, move))
    * (move.getPriority(boss) > 0 ? 1 : firstChance);
  return RETALIATION * danger * koChance * boss.getHpRatio();
}

/** What fainting to a hit that a knockout would have prevented costs. */
const RETALIATION = 50;
/** The share of its HP that somebody the boss has not seen yet is taken to keep on the way in. */
const STRANGER_RELIEF = 0.55;

/** Put itself in the player's place: is there a reason to switch, and somebody to switch to? */
function readSwitch(boss: EnemyPokemon, { opponents, threat, firstChance }: Outlook): SwitchRead | null {
  const reader = getReader();
  const [opponent] = opponents;
  if (reader.trust === 0 || globalScene.currentBattle.double || !opponent?.isPlayer() || opponent.isTrapped()) {
    return null;
  }
  const known = getKnownPlayerParty().filter(member => !member.isOnField());
  // Poke Balls show how many are left, but not who they are.
  const strangers = globalScene
    .getPlayerParty()
    .filter(member => !member.isOnField() && !member.isFainted() && !known.includes(member)).length;
  if (known.length + strangers === 0) {
    return null;
  }

  const attack = getBestAttackOn(boss, opponent);
  const attackFirst = attack.hasPriority ? 1 : firstChance;
  const danger = threat > 0 ? getPressure(boss, [opponent]).faintChance : 0;
  const reliefs = [
    ...known.map(member =>
      attack.move ? 1 - Math.min(1, (0.925 * getHighestDamage(boss, member, attack.move)) / member.hp) : 1,
    ),
    ...new Array<number>(strangers).fill(STRANGER_RELIEF),
  ];
  const chance = getSwitchChance({
    peril: Math.max(attack.koChance * (1 - danger * (1 - attackFirst)), 0.0035 * Math.min(100, attack.value)),
    counter: danger * (1 - attack.koChance * attackFirst),
    hpRatio: opponent.getHpRatio(),
    relief: Math.max(...reliefs),
    boosts: BATTLE_STATS.reduce((total, stat) => total + opponent.getStatStage(stat), 0),
  });
  const belief =
    getBelief(chance, reader, (globalScene.randBattleSeedInt(101) - 50) / 50)
    * getResistance(reader, attack.koChance, opponent.getHpRatio());
  console.log(`Boss read (${reader.name}): switch ${Math.round(100 * chance)}%, acts on ${Math.round(100 * belief)}%`);

  const entryChances = getEntryChances(reliefs);
  const free = { isFree: true, threat: 0, lateChance: 0 } as const;
  const entries = known.map(
    (newcomer, index): Entry => ({
      chance: entryChances[index],
      outlook: { ...free, firstChance, opponents: [newcomer] },
      isStranger: false,
    }),
  );
  const strangerChance = entryChances.slice(known.length).reduce((a, b) => a + b, 0);
  if (strangerChance > 0) {
    entries.push({
      chance: strangerChance,
      outlook: { ...free, firstChance: 0.5, opponents: [opponent] },
      isStranger: true,
    });
  }
  return { belief, entries, danger, firstChance };
}

/** What a move does to somebody it does not know: a hit without type advantage, against the opponent's defenses. */
function getValueOnStranger(boss: EnemyPokemon, outlook: Outlook, move: Move): number {
  const [opponent] = outlook.opponents;
  if (isProtection(move) || GAMBLES[move.id] !== undefined) {
    return 0;
  }
  if (!move.is("AttackMove")) {
    const { targets } = getMoveTargets(boss, move.id);
    return targets.includes(opponent.getBattlerIndex())
      ? 25 * getPlaystyle().status
      : Math.max(...getOptions(boss, move, outlook).map(({ value }) => value));
  }
  const effectiveness = opponent.getMoveEffectiveness(boss, move);
  const damage =
    effectiveness > 0 ? getHighestDamage(boss, opponent, move) / effectiveness / opponent.getMaxHp() : move.power / 250;
  return 90 * Math.min(1, damage) * getHitChance(boss, opponent, move);
}

function getOptions(boss: EnemyPokemon, move: Move, outlook: Outlook): Option[] {
  const { targets, multiple } = getMoveTargets(boss, move.id);
  // If the opponent switches, the move hits whoever comes in.
  const field = globalScene
    .getField()
    .map(pokemon => (outlook.isFree && pokemon?.isPlayer() ? outlook.opponents[0] : pokemon));
  // Counter and the like have no target yet, and only pay off if the player attacks the right way.
  if (targets.length === 0 || targets[0] === BattlerIndex.ATTACKER) {
    return [{ moveId: move.id, targets, value: targets.length === 0 ? -100 : 10 }];
  }
  if (multiple) {
    const values = targets.map(index => getValue(boss, field[index], move, outlook));
    // Field-wide status moves list both sides; their effect is scored once.
    const value = move.category === MoveCategory.STATUS ? Math.max(...values) : values.reduce((a, b) => a + b, 0);
    return [{ moveId: move.id, targets, value }];
  }
  return targets.map(index => ({
    moveId: move.id,
    targets: [index],
    value: getValue(boss, field[index], move, outlook),
  }));
}

function getValue(boss: EnemyPokemon, target: Pokemon, move: Move, outlook: Outlook): number {
  const gamble = GAMBLES[move.id];
  if (outlook.isFree && (isProtection(move) || gamble !== undefined)) {
    // There is nothing to protect from, or to be faster than.
    return 0;
  }
  if (
    move.name.endsWith(" (N)")
    || (gamble === undefined && !isProtection(move) && !move.applyConditions(boss, target, -1))
  ) {
    return -100;
  }

  const partnerPlan = getPartnerPlan(boss, target);
  if (partnerPlan?.move === move && move.category === MoveCategory.STATUS) {
    // The second one to do the same thing achieves nothing.
    return -50;
  }

  const isAttack = move.is("AttackMove");
  const hpLeft = Math.max(1, target.hp - (partnerPlan?.damage ?? 0));
  const situation = { ...outlook, style: getPlaystyle() };
  const prospect = isAttack
    ? undefined
    : (getProspect(boss, target, move, situation)
      ?? getSetup(boss, target === boss ? outlook.opponents[0] : target, move, situation));
  if (prospect && typeof prospect === "object" && outlook.plan && !isPivot(move)) {
    const hitChance = getHitChance(boss, target, move);
    return outlook.plan({ hitChance, ...prospect }, move.getPriority(boss) > 0);
  }
  let value = isAttack
    ? getAttackValue(boss, target, move, hpLeft)
    : prospect && typeof prospect === "object"
      ? prospect.payoff
      : (prospect ?? getStatusValue(boss, target, move, outlook));
  if (isPivot(move) && (!isAttack || value > IMMUNE_VALUE)) {
    value += getPivotGain(boss, outlook, isAttack);
  }
  if (value > 0) {
    value *= getHitChance(boss, target, move) * (gamble ?? 1);
    if (move.getPriority(boss) <= 0) {
      value *= 1 - (isAttack ? 0.65 : 0.9) * outlook.lateChance;
    }
    if (boss.status?.effect === StatusEffect.SLEEP && !move.hasAttr("BypassSleepAttr")) {
      value *= 0.3;
    }
    if (partnerPlan && target.isPlayer() !== boss.isPlayer()) {
      // Finishing off what the partner has weakened is good, piling onto what it knocks out is not.
      value *= 1 - 0.8 * partnerPlan.koChance;
    }
  }
  // Hitting its own partner is as bad as hitting the player is good, and pointless if the partner is immune.
  return isAttack && target.isPlayer() === boss.isPlayer() && target !== boss ? Math.min(-value, 0) : value;
}

const isPivot = (move: Move) => move.getAttrs("ForceSwitchOutAttr").some(attr => attr.selfSwitch);

/** What it is worth that somebody else takes over after the move. */
function getPivotGain(boss: EnemyPokemon, { firstChance, opponents, isFree }: Outlook, isAttack: boolean): number {
  const bench = getBench(boss);
  if (bench.length === 0 || opponents.length === 0) {
    // An attack is still an attack.
    return isAttack ? 0 : -100;
  }
  const { caution, pivot } = getAttitude(opponents);
  const values = bench.map(({ member }) => {
    // Whoever comes in before the opponent has acted takes the hit instead.
    const hit = firstChance > 0.5 && !isFree ? Math.min(1, getPressure(member, opponents).share) * member.hp : 0;
    return getForecast(member, opponents, caution, hit).value - (100 * caution * hit) / member.getMaxHp();
  });
  const gain = 0.5 * (Math.max(...values) - getForecast(boss, opponents, caution).value);
  return Math.min(40, Math.max(-15, gain)) * pivot;
}

interface PartnerPlan {
  move: Move;
  damage: number;
  koChance: number;
}

/** What the partner, if it has already chosen, is about to do to the target this turn. */
function getPartnerPlan(boss: EnemyPokemon, target: Pokemon): PartnerPlan | null {
  const partner = boss.getAlly() as EnemyPokemon | undefined;
  const command = partner?.isActive(true) ? globalScene.currentBattle.turnCommands[partner.getBattlerIndex()] : null;
  if (
    !partner
    || command?.command !== Command.FIGHT
    || !command.move?.targets.includes(target.getBattlerIndex())
    || !allMoves[command.move.move]
  ) {
    return null;
  }
  const move = allMoves[command.move.move];
  if (!move.is("AttackMove")) {
    return { move, damage: 0, koChance: 0 };
  }
  const highest = getHighestDamage(partner, target, move);
  const hitChance = getHitChance(partner, target, move);
  return {
    move,
    damage: 0.925 * highest * hitChance,
    koChance: hitChance * getKnockoutChance(partner, target, move, highest),
  };
}

function getHitChance(boss: EnemyPokemon, target: Pokemon, move: Move): number {
  if (target === boss) {
    return 1;
  }
  const accuracy = move.calculateBattleAccuracy(boss, target, true);
  return accuracy < 0 ? 1 : Math.min(1, (accuracy * boss.getAccuracyMultiplier(target, move)) / 100);
}

/** What the boss takes for the damage of a full use of the move with the best roll, against average stats. */
function getHighestDamage(boss: EnemyPokemon, target: Pokemon, move: Move): number {
  const { damage } = target.getAttackDamage({
    source: boss,
    move,
    isCritical: move.hasAttr("CritOnlyAttr") || !!boss.getTag(BattlerTagType.ALWAYS_CRIT),
    simulated: true,
  });
  return damage * getHitCount(boss, move) * getJudgement(boss, target, true, move);
}

/** What an attack without any effect is worth. It does not let its user leave, either. */
const IMMUNE_VALUE = -50;

function getAttackValue(boss: EnemyPokemon, target: Pokemon, move: Move, hp = target.hp): number {
  const highest = getHighestDamage(boss, target, move);
  if (highest <= 0) {
    return IMMUNE_VALUE;
  }
  const koChance = getKnockoutChance(boss, target, move, highest, hp);
  let value = Math.min(1, (0.925 * highest) / hp) * 100 + koChance * KO_BONUS;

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
  const side = target.isPlayer() === boss.isPlayer() ? 1 : -1;
  const score =
    move.getUserBenefitScore(boss, target, move)
    + side * targetWeight * Move.prototype.getTargetBenefitScore.call(move, boss, target, move);
  return Number.isNaN(score) ? 0 : Math.min(20, Math.max(-20, score));
}

/** The value of a status move that there is no plan for. */
function getStatusValue(boss: EnemyPokemon, target: Pokemon, move: Move, { threat }: Outlook): number {
  const score = getEffectScore(boss, target, move);
  if (score <= 0) {
    return score;
  }
  // Without the time to use them, boosts are worth little (`getSetup`).
  if (move.getAttrs("StatStageChangeAttr").some(attr => attr.selfTarget && attr.stages > 0)) {
    return score;
  }
  return 5 * score * (1 - 0.7 * Math.min(1, threat));
}

function getOutlook(boss: EnemyPokemon): Outlook {
  const opponents = boss.getOpponents();
  const { share, faintChance } = getPressure(boss, opponents);
  const firstChance = getLowestFirstChance(boss, opponents);
  return { threat: share, lateChance: faintChance * (1 - firstChance), firstChance, opponents };
}

/** The chance to act before everyone on the other side, or rather before the fastest of them. */
function getLowestFirstChance(boss: EnemyPokemon, opponents: readonly Pokemon[]): number {
  return Math.min(1, ...opponents.map(opponent => getFirstStrikeChance(boss, opponent)));
}

/** The team members that could take over. In a pair, everyone sends out their own Pokemon. */
function getBench(boss: EnemyPokemon): { member: EnemyPokemon; index: number }[] {
  return getOwnParty(boss)
    .map((member, index) => ({ member, index }))
    .filter(
      ({ member }) => !member.isOnField() && member.isAllowedInBattle() && member.trainerSlot === boss.trainerSlot,
    );
}

/** How much the boss minds losing HP right now, and how much it likes to pivot. */
function getAttitude(opponents: readonly Pokemon[]): { caution: number; pivot: number } {
  const { caution, stall, pivot } = getPlaystyle();
  // Time is on the side of whoever has poisoned the other. A stalling boss brings in who can wait the longest.
  const isWaiting = stall > 1 && opponents.some(opponent => getResidualDamage(opponent) > 0);
  return { caution: getBossTemper().caution * caution * (isWaiting ? 1.3 : 1), pivot };
}

/** What sacrificing a Pokemon gains: the next one comes in without taking a hit. */
const TEMPO = 10;
/** The most a newcomer may risk on its way in: its chance to faint, and the share of its HP that the hit takes. */
const MAX_ENTRY_RISK = 0.1;
const MAX_ENTRY_SHARE = 0.7;
/** The most a Pokemon may risk by staying in for U-turn or the like instead of switching right away. */
const MAX_PIVOT_RISK = 0.25;

/**
 * Decide whether to pull a Pokemon out, and for whom, by weighing the next two turns of either choice.
 *
 * Staying is worth the damage it can still deal, minus the HP it may lose. Fainting costs only the HP that was left,
 * and brings in the next Pokemon unharmed, so a weakened one is worth sacrificing while a healthy one is not.
 * Switching costs the hit that the newcomer takes, and is worth how well it does afterwards.
 * Close calls can go either way, and the trainer's temper tips the scales.
 * @returns The party index to switch to, or `null` to stay
 */
export function pickSwitch(boss: EnemyPokemon): number | null {
  const opponents = boss.getOpponents();
  if (opponents.length === 0) {
    return null;
  }
  const { name } = getBossTemper();
  const { caution } = getAttitude(opponents);
  const bench = getBench(boss);
  if (bench.length === 0) {
    return null;
  }

  const importance = getImportance([boss, ...bench.map(({ member }) => member)]);
  const careFor = (member: EnemyPokemon) => caution * (importance.get(member) ?? 1);
  const current = getForecast(boss, opponents, careFor(boss));
  if (current.faintChance < MAX_PIVOT_RISK && canPivot(boss, opponents)) {
    // Leaving with U-turn does the same, and deals damage on the way.
    return null;
  }
  const replacement = Math.max(...bench.map(({ member }) => getForecast(member, opponents, caution).value));
  const stay =
    current.value
    + getPlanGain(boss)
    + (1 - current.faintChance) * current.value
    + current.faintChance * (replacement + TEMPO) // Bad poison gets worse every turn, and starts over after a switch.
    - (boss.status?.effect === StatusEffect.TOXIC ? 150 * getResidualDamage(boss) : 0);

  const options = bench.flatMap(({ member, index }) => {
    const entry = getPressure(member, opponents);
    // Only someone who can reasonably take the hit is worth switching to.
    if (entry.faintChance > MAX_ENTRY_RISK || entry.share > MAX_ENTRY_SHARE) {
      return [];
    }
    const hit = Math.min(1, entry.share) * member.hp;
    // If the newcomer faints on the way in, the problem is still there.
    const afterwards =
      (1 - entry.faintChance) * getForecast(member, opponents, careFor(member), hit).value
      + entry.faintChance * (current.value + TEMPO);
    return [{ index, value: afterwards - (100 * careFor(member) * hit) / member.getMaxHp() + getWeatherBonus(member) }];
  });
  if (options.length === 0) {
    return null;
  }
  const best = options.reduce((a, b) => (b.value > a.value ? b : a));

  // An even choice is a coin toss, and a clear one is certain.
  const chance = Math.round(100 / (1 + Math.exp((stay - best.value) / 8)));
  const isSwitching = chance >= 90 || (chance > 10 && globalScene.randBattleSeedInt(100) < chance);
  console.log(
    `Boss switch (${name}): ${Math.round(100 * current.faintChance)}% to faint at ${Math.round(100 * boss.getHpRatio())}% HP,`
      + ` stay ${Math.round(stay)}, switch ${Math.round(best.value)}, chance ${chance}% -> ${isSwitching ? "switch" : "stay"}`,
  );
  return isSwitching ? best.index : null;
}

/** How much more than its attacks something else that it can do right now is worth, such as healing or setting hazards. */
function getPlanGain(boss: EnemyPokemon): number {
  const pool = boss.getMoveset().filter(move => move.isUsable(boss, false, true)[0]);
  const outlook = getOutlook(boss);
  addPlans(boss, pool, outlook, null);
  if (!outlook.plan) {
    return 0;
  }
  const getBest = (isAttack: boolean) =>
    Math.max(
      0,
      ...pool
        .map(({ moveId }) => allMoves[moveId])
        .filter(move => move.is("AttackMove") === isAttack)
        .flatMap(move => getOptions(boss, move, outlook).map(({ value }) => value)),
    );
  return Math.max(0, getBest(false) - getBest(true));
}

/**
 * How much more, or less, than usual the HP of each team member counts.
 * Whoever does best against the rest of the player's team wins the battle later, if it is still around by then.
 * Those that cannot do much more are the ones to sacrifice.
 */
export function getImportance(team: readonly EnemyPokemon[]): Map<EnemyPokemon, number> {
  const { lookahead } = getReader();
  const rest = getKnownPlayerParty().filter(member => !member.isOnField());
  if (lookahead === 0 || rest.length === 0) {
    return new Map();
  }
  const scores = team.map(
    member => rest.reduce((total, foe) => total + getForecast(member, [foe], 1).value, 0) / rest.length,
  );
  const average = scores.reduce((a, b) => a + b, 0) / scores.length;
  return new Map(
    team.map((member, index) => {
      const lead = Math.min(1, Math.max(-0.6, (scores[index] - average) / 50));
      return [member, 1 + 0.5 * lookahead * lead];
    }),
  );
}

/** Bringing back the weather that the whole team relies on. */
function getWeatherBonus(member: EnemyPokemon): number {
  const { weatherType } = getPlaystyle();
  if (weatherType === undefined || globalScene.arena.weather?.weatherType === weatherType) {
    return 0;
  }
  return WEATHER_USES[weatherType]?.setters.some(ability => member.hasAbility(ability)) ? 25 : 0;
}

function canPivot(boss: EnemyPokemon, opponents: readonly Pokemon[]): boolean {
  return boss.getMoveset().some(pokemonMove => {
    const move = pokemonMove.getMove();
    return (
      move.is("AttackMove")
      && isPivot(move)
      && pokemonMove.isUsable(boss, false, true)[0]
      && opponents.some(opponent => getHighestDamage(boss, opponent, move) > 0)
    );
  });
}

interface Forecast {
  /** What one turn against the opponents is worth: damage dealt minus HP at risk, both in percent. */
  value: number;
  faintChance: number;
}

function getForecast(member: EnemyPokemon, opponents: readonly Pokemon[], caution: number, damageTaken = 0): Forecast {
  const danger = getPressure(member, opponents, damageTaken);
  const attack = getBestAttack(member, opponents);
  const firstChance = attack.hasPriority ? 1 : getLowestFirstChance(member, opponents);
  // A knockout that comes first prevents all harm from that opponent.
  const harmChance = 1 - (attack.koChance * firstChance) / opponents.length;
  const faintChance = danger.faintChance * harmChance;
  const hpLeft = (100 * Math.max(0, member.hp - damageTaken)) / member.getMaxHp();
  const loss = hpLeft * (faintChance + (harmChance - faintChance) * Math.min(1, danger.share));
  return { value: attack.value * (1 - danger.faintChance * (1 - firstChance)) - caution * loss, faintChance };
}

/** How well a team member would do against the opponents, for choosing who comes in next. */
export function rateMember(member: EnemyPokemon, opponents: readonly Pokemon[]): number {
  const { share, faintChance } = getPressure(member, opponents);
  const lateChance = faintChance * (1 - getLowestFirstChance(member, opponents));
  const hazards = globalScene.arena
    .findTagsOnSide(tag => tag instanceof EntryHazardTag, getSide(member))
    .reduce((total, tag) => total * (tag as EntryHazardTag).getMatchupScoreMultiplier(member), 1);
  const score = getBestAttack(member, opponents).value * (1 - 0.65 * lateChance) - 60 * faintChance;
  // Kept above zero, so that hazards always count against it.
  return Math.max(1, 200 + score - 40 * Math.min(1, share)) * hazards;
}

interface BestAttack {
  move: Move | null;
  value: number;
  koChance: number;
  hasPriority: boolean;
}

function getBestAttack(boss: EnemyPokemon, opponents: readonly Pokemon[]): BestAttack {
  return opponents.map(opponent => getBestAttackOn(boss, opponent)).reduce((a, b) => (b.value > a.value ? b : a));
}

function getBestAttackOn(boss: EnemyPokemon, opponent: Pokemon): BestAttack {
  const best: BestAttack = { move: null, value: 0, koChance: 0, hasPriority: false };
  for (const pokemonMove of boss.getMoveset()) {
    const move = pokemonMove.getMove();
    if (!move.is("AttackMove") || !pokemonMove.isUsable(boss, false, true)[0] || GAMBLES[move.id] !== undefined) {
      continue;
    }
    if (!move.applyConditions(boss, opponent, -1)) {
      continue;
    }
    const hitChance = getHitChance(boss, opponent, move);
    const value = hitChance * getAttackValue(boss, opponent, move);
    if (value > best.value) {
      best.move = move;
      best.value = value;
      best.koChance = hitChance * getKnockoutChance(boss, opponent, move, getHighestDamage(boss, opponent, move));
      best.hasPriority = move.getPriority(boss) > 0;
    }
  }
  return best;
}
