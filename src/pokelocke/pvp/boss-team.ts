/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesTmMoves } from "#balance/tms";
import { allMoves } from "#data/data-lists";
import { getTypeDamageMultiplier } from "#data/type";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { PERMANENT_STATS, Stat } from "#enums/stat";
import type { EnemyPokemon } from "#field/pokemon";
import { getSpeciesSets, isMoveAllowed } from "#pokelocke/content/competitive-sets";
import { pickEnemyItem } from "#pokelocke/content/enemy-items";
import { getFinalForm, getTrainerSpeciesPool } from "#pokelocke/content/species-pools";
import type { MemberView } from "#pokelocke/pvp/protocol";
import { createPlannedEnemy, getBadgesByThen, getSuitableItem } from "#pokelocke/run/battle-setup";
import { HAZARD_BADGES, HAZARDS } from "#pokelocke/run/playstyles";
import { getPreparedSet } from "#pokelocke/run/prepared-set";
import type { PokelockeTeamMember } from "#pokelocke/run/run-node";
import type { PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";
import type { Move } from "#types/move-types";

/** What the boss player can choose from: who joins a team, what they hold and which moves they know. */

export const DRAFT_OPTIONS = 3;
export const ITEM_OPTIONS = 3;
export const MAX_MOVES = 4;
const SWAP_OPTIONS = 3;
/** The options of a draft are at most this far apart in base stats, if there are enough species. */
const SIMILAR_TOTALS = [50, 100, Number.POSITIVE_INFINITY];
/** Weaker attacks are not worth offering. */
const MIN_POWER = 55;
const MAX_PER_TYPE = 2;

/** A team member with everything settled, and what the boss player sees of it. */
export interface PreparedMember {
  member: PokelockeTeamMember;
  view: MemberView;
}

// #region Members

/** Settle everything about a member of a team that would otherwise be rolled when the battle starts. */
export function prepareMember(battle: PokelockeBattlePlan, index: number, member: PokelockeTeamMember): PreparedMember {
  const opponent = battle.step.opponent!;
  const team = opponent.team.slice();
  team[index] = member;
  const badges = getBadgesByThen(battle.node);
  const enemy = createPlannedEnemy({ ...battle, step: { ...battle.step, opponent: { ...opponent, team } } }, index);
  try {
    // Nobody may throw themselves away to take somebody along. See section 5 of the plan.
    for (const [slot, { moveId }] of enemy.moveset.entries()) {
      if (!isMoveAllowed(enemy, moveId)) {
        const [swap] = getMoveSwaps(enemy, slot, badges);
        if (swap !== undefined) {
          enemy.setMove(slot, swap);
        }
      }
    }
    const heldItemId = member.heldItemId && getSuitableItem(member.heldItemId, enemy);
    const prepared: PokelockeTeamMember = {
      ...member,
      ...(heldItemId ? { heldItemId } : {}),
      set: getPreparedSet(enemy),
    };
    return { member: prepared, view: createMemberView(enemy, prepared, badges) };
  } finally {
    enemy.destroy();
  }
}

function createMemberView(
  enemy: EnemyPokemon,
  { heldItemId, teraType }: PokelockeTeamMember,
  badges: number,
): MemberView {
  return {
    speciesId: enemy.species.speciesId,
    name: enemy.getNameToRender(),
    formIndex: enemy.formIndex,
    gender: enemy.gender,
    level: enemy.level,
    types: enemy.getTypes(),
    stats: PERMANENT_STATS.map(stat => enemy.getStat(stat, false)),
    ability: enemy.getAbility().id,
    moves: enemy.moveset.map(({ moveId }) => moveId),
    itemId: heldItemId ?? null,
    tera: teraType ?? null,
    learnable: getLearnableMoves(enemy, badges),
  };
}

// #endregion
// #region Moves

const isAttack = (move: Move) => move.category !== MoveCategory.STATUS;

/** Moves from the sets of a species, which are the only ones that somebody has thought about. */
function getSetMoves(speciesId: SpeciesId): Set<MoveId> {
  return new Set(
    [speciesId, getFinalForm(speciesId).speciesId].flatMap(
      id => getSpeciesSets(id)?.sets.flatMap(set => set.moves) ?? [],
    ),
  );
}

/**
 * Every move that a Pokemon can learn, except for those that no opponent may have.
 * @param badges - Badges that the player has when they meet it. Hazards have to wait, as for every boss
 */
function getLearnableMoves(enemy: EnemyPokemon, badges: number): MoveId[] {
  const { speciesId } = enemy.species;
  const fromLevels = enemy.getLevelMoves(1, true, false, true).map(([, moveId]) => moveId);
  const fromTms = (speciesTmMoves[speciesId] ?? []).filter(tm => typeof tm === "number");
  return [...new Set<MoveId>([...getSetMoves(speciesId), ...fromLevels, ...fromTms])].filter(
    moveId => (badges >= HAZARD_BADGES || !HAZARDS.includes(moveId)) && isMoveAllowed(enemy, moveId),
  );
}

/** Whether somebody could know exactly these moves. Without an attack, a taunt would leave them helpless. */
export function isLegalMoveset({ moves: known, learnable }: MemberView, moves: readonly MoveId[]): boolean {
  return (
    moves.length >= known.length
    && moves.length <= MAX_MOVES
    && new Set(moves).size === moves.length
    && moves.every(moveId => known.includes(moveId) || learnable.includes(moveId))
    && moves.some(moveId => isAttack(allMoves[moveId]))
  );
}

/**
 * Good moves that a Pokemon could have instead of one that it may not have, best first.
 * @param badges - Badges that the player has when they meet it. Hazards have to wait, as for every boss
 */
function getMoveSwaps(enemy: EnemyPokemon, slot: number, badges: number): MoveId[] {
  const known = enemy.moveset.map(({ moveId }) => allMoves[moveId]);
  const others = known.filter((_, index) => index !== slot);
  const { speciesId } = enemy.species;
  const fromSets = getSetMoves(speciesId);
  const candidates = getLearnableMoves(enemy, badges)
    .filter(moveId => !known.some(({ id }) => id === moveId))
    .map(moveId => ({ move: allMoves[moveId], value: rateMove(enemy, allMoves[moveId], fromSets.has(moveId)) }))
    .filter(
      ({ move, value }) =>
        value > 0 // Two attacks of the same kind only get in each other's way.
        && !(isAttack(move) && others.some(other => isAttack(other) && other.type === move.type)),
    )
    .sort((a, b) => b.value - a.value || a.move.id - b.move.id)
    .map(({ move }) => move);

  const attacks: Move[] = [];
  for (const move of candidates.filter(isAttack)) {
    if (!attacks.some(({ type }) => type === move.type)) {
      attacks.push(move);
    }
  }
  // Somebody without an attack could not do anything once taunted.
  const support = others.some(isAttack) ? candidates.filter(move => !isAttack(move)) : [];
  const supportCount = Math.min(support.length, Math.max(1, SWAP_OPTIONS - attacks.length));
  return [...attacks.slice(0, SWAP_OPTIONS - supportCount), ...support.slice(0, supportCount)].map(({ id }) => id);
}

/** @returns 0 for moves that are not worth offering */
function rateMove(enemy: EnemyPokemon, move: Move, isFromSet: boolean): number {
  if (move.id === MoveId.TERA_BLAST) {
    // Nothing special without Terastallizing, and the ace has better.
    return 0;
  }
  if (!isAttack(move)) {
    // Only real sets know which of the many are any good.
    return isFromSet ? 100 : 0;
  }
  // Moves that only work now and then, such as Dream Eater, are for sets that are made for them.
  const isConditional = [move["conditions"], move["conditionsSeq2"], move["conditionsSeq3"]].some(
    list => list.length > 0,
  );
  const isRisky =
    move.hasAttr("RechargeAttr") || move.isChargingMove() || move.hasAttr("DelayedAttackAttr") || isConditional;
  if (!isFromSet && (move.power < MIN_POWER || isRisky)) {
    return 0;
  }
  const isPhysical = move.category === MoveCategory.PHYSICAL;
  const [own, other] = isPhysical ? ([Stat.ATK, Stat.SPATK] as const) : ([Stat.SPATK, Stat.ATK] as const);
  const fit = Math.min(1, enemy.getStat(own, false) / enemy.getStat(other, false)) ** 2;
  const accuracy = move.accuracy < 0 ? 1 : move.accuracy / 100;
  return Math.max(move.power, 60) * accuracy * fit * (enemy.isOfType(move.type) ? 1.5 : 1) * (isFromSet ? 1.3 : 1);
}

// #endregion
// #region Drafts

function getTypes(speciesId: SpeciesId): PokemonType[] {
  const { type1, type2 } = getFinalForm(speciesId);
  return type2 === null || type2 === type1 ? [type1] : [type1, type2];
}

function getWeakness(speciesId: SpeciesId, attackType: PokemonType): number {
  return getTypes(speciesId).reduce((total, type) => total * getTypeDamageMultiplier(attackType, type), 1);
}

/** How much somebody would add to a team. See section 5 of `competitive-sets-plan.md`. */
export function getDraftWeight(speciesId: SpeciesId, team: readonly SpeciesId[], gymType?: PokemonType): number {
  if (team.includes(speciesId)) {
    return 0;
  }
  const types = getTypes(speciesId).filter(type => type !== gymType);
  const countOf = (type: PokemonType) => team.filter(id => getTypes(id).includes(type)).length;
  if (types.some(type => countOf(type) >= MAX_PER_TYPE)) {
    return 0;
  }
  let weight = 10;
  // Somebody who can take the hits that everybody else is afraid of
  const isCover = Object.values(PokemonType)
    .filter(type => typeof type === "number" && type >= PokemonType.NORMAL && type < PokemonType.STELLAR)
    .some(type => {
      const weak = team.filter(id => getWeakness(id, type as PokemonType) > 1).length;
      return weak >= 2 && weak > team.length / 3 && getWeakness(speciesId, type as PokemonType) < 1;
    });
  if (isCover) {
    weight *= 4;
  }
  if (types.some(type => countOf(type) > 0)) {
    weight = Math.ceil(weight / 5);
  }
  return weight;
}

function pickWeighted(picker: SeededPicker, options: readonly SpeciesId[], weigh: (id: SpeciesId) => number) {
  const weights = options.map(weigh);
  let roll = picker.nextInt(weights.reduce((a, b) => a + b, 0));
  return options.find((_, index) => {
    roll -= weights[index];
    return weights[index] > 0 && roll < 0;
  });
}

/**
 * Three species of similar strength that differ in type, so that none of them is the obvious pick.
 * @param planned - Whoever the slot was meant for, to be one of them
 */
export function pickDraftSpecies(
  picker: SeededPicker,
  pool: readonly SpeciesId[],
  team: readonly SpeciesId[],
  gymType?: PokemonType,
  planned?: SpeciesId,
): SpeciesId[] {
  const weigh = (speciesId: SpeciesId) => getDraftWeight(speciesId, team, gymType);
  const first = planned ?? pickWeighted(picker, pool, weigh) ?? picker.pick(pool);
  const picked = [first];
  const total = getFinalForm(first).baseTotal;
  const describe = (speciesId: SpeciesId) => getTypes(speciesId).sort().join();
  while (picked.length < DRAFT_OPTIONS) {
    const left = pool.filter(id => !picked.includes(id));
    if (left.length === 0) {
      break;
    }
    const isSimilar = (id: SpeciesId, limit: number) => Math.abs(getFinalForm(id).baseTotal - total) <= limit;
    const isNew = (id: SpeciesId) => picked.every(other => describe(other) !== describe(id));
    const next =
      SIMILAR_TOTALS.map(limit =>
        pickWeighted(
          picker,
          left.filter(id => isSimilar(id, limit) && isNew(id)),
          weigh,
        ),
      ).find(id => id !== undefined) ?? picker.pick(left);
    picked.push(next);
  }
  return picker.pickUnique(picked, picked.length);
}

/** Everybody that a gym leader could have, as in `run-generator.ts`. */
export function getGymPool(gymType: PokemonType, badges: number): SpeciesId[] {
  return getTrainerSpeciesPool([gymType], 4 + Math.floor(badges / 2), badges >= 6 ? 470 : badges >= 3 ? 440 : 0);
}

export function getChampionPool(): SpeciesId[] {
  return getTrainerSpeciesPool([], 8, 510);
}

/** An item for a new member of a team, if its place comes with one. */
export function pickDraftItem(
  picker: SeededPicker,
  speciesId: SpeciesId,
  badges: number,
  team: readonly PokelockeTeamMember[],
): string {
  return pickEnemyItem(picker, speciesId, badges, new Set(team.flatMap(({ heldItemId }) => heldItemId ?? [])));
}

/** Items to choose from for a member of a team, beginning with the one that they have, if any. */
export function pickItemOptions(
  picker: SeededPicker,
  { heldItemId }: PokelockeTeamMember,
  speciesId: SpeciesId,
  badges: number,
  teammates: readonly PokelockeTeamMember[],
): string[] {
  const options = heldItemId ? [heldItemId] : [];
  const taken = new Set(teammates.flatMap(teammate => teammate.heldItemId ?? []));
  // Early on, there are so few items that some have to come from a little later.
  for (let stage = badges; options.length < ITEM_OPTIONS && stage < badges + 4; ) {
    const next = pickEnemyItem(picker, speciesId, stage, new Set([...taken, ...options]));
    if (options.includes(next) || taken.has(next)) {
      stage++;
    } else {
      options.push(next);
    }
  }
  return options;
}

// #endregion
