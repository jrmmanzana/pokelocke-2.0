/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { speciesTmMoves } from "#balance/tms";
import { allMoves } from "#data/data-lists";
import type { AbilityId } from "#enums/ability-id";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
import { isUnfairMove } from "#pokelocke/rules/fair-moves";
import { getReminderLevel } from "#pokelocke/rules/move-levels";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";
import type { Move } from "#types/move-types";
import data from "../data/competitive-sets.json";

/**
 * Real competitive sets, from the Random Battles of Pokemon Showdown.
 * They are made for random teams, so each one works on its own. `scripts/pokelocke/import-competitive-sets.js` imports them.
 */

interface SetTemplate {
  role: string;
  /** Often more than four, to pick from. */
  moves: MoveId[];
  abilities: AbilityId[];
}

interface SpeciesSets {
  /** The generation of Showdown that the sets are from. */
  generation: string;
  /** Showdown levels strong Pokemon down, so a low level means a strong one. Only compare it within a generation. */
  level: number;
  sets: SetTemplate[];
}

export interface CompetitiveSet {
  role: string;
  moves: MoveId[];
  /** Abilities that go with the moves, for this species or the one that the set was borrowed from. */
  abilities: AbilityId[];
  /** Whether the set belongs to an evolution. */
  isBorrowed: boolean;
}

const MAX_MOVES = 4;
/** A set that needs more changes than this to suit its level has lost its point. */
const MAX_REPLACEMENTS = 1;

/** The AI does not know yet how to stall or when to set hazards, so it only gets these if there is nothing else. */
const SUPPORT_ROLES: readonly string[] = ["Bulky Support", "Fast Support"];
const SETUP_ROLES: readonly string[] = ["Setup Sweeper", "Bulky Setup", "Fast Bulky Setup"];

const speciesSets = data.species as unknown as Readonly<Partial<Record<SpeciesId, SpeciesSets>>>;

export function getSpeciesSets(speciesId: SpeciesId): SpeciesSets | undefined {
  return speciesSets[speciesId];
}

/**
 * Build a competitive set that a Pokemon can have at its level.
 * It uses the sets of its species, or else those of what it evolves into.
 * @returns `null` if no set suits it, in which case it should keep the moves that the game generates
 */
export function buildCompetitiveSet(pokemon: Pokemon, picker: SeededPicker): CompetitiveSet | null {
  const { speciesId } = pokemon.species;
  return (
    pickSet(pokemon, speciesSets[speciesId]?.sets ?? [], picker, false)
    ?? pickSet(
      pokemon,
      getEvolutions(speciesId).flatMap(id => speciesSets[id]?.sets ?? []),
      picker,
      true,
    )
  );
}

function getEvolutions(speciesId: SpeciesId): SpeciesId[] {
  const next = (pokemonEvolutions[speciesId] ?? []).map(evolution => evolution.speciesId);
  return [...new Set([...next, ...next.flatMap(getEvolutions)])];
}

function pickSet(
  pokemon: Pokemon,
  templates: readonly SetTemplate[],
  picker: SeededPicker,
  isBorrowed: boolean,
): CompetitiveSet | null {
  const shuffled = picker.pickUnique(templates, templates.length);
  const isSupport = ({ role }: SetTemplate) => SUPPORT_ROLES.includes(role);
  for (const template of [...shuffled.filter(set => !isSupport(set)), ...shuffled.filter(isSupport)]) {
    const moves = pickMoves(pokemon, template, picker);
    if (moves) {
      return { role: template.role, moves, abilities: template.abilities, isBorrowed };
    }
  }
  return null;
}

/** Whether a Pokemon may have a move by now, no matter how it would learn it. */
export function isMoveAllowed(pokemon: Pokemon, moveId: MoveId): boolean {
  const move = allMoves[moveId];
  return (
    !!move
    && !move.name.endsWith(" (N)")
    && !isUnfairMove(pokemon, move)
    && !tradesUser(move)
    && pokemon.level >= getReminderLevel(pokemon, moveId)
  );
}

function pickMoves(pokemon: Pokemon, { role, moves }: SetTemplate, picker: SeededPicker): MoveId[] | null {
  const size = Math.min(MAX_MOVES, moves.length);
  const allowed = moves.filter(moveId => isMoveAllowed(pokemon, moveId));
  if (allowed.length < size - MAX_REPLACEMENTS) {
    return null;
  }

  const chosen: Move[] = [];
  const pool = picker.pickUnique(allowed, allowed.length).map(moveId => allMoves[moveId]);
  const add = (isWanted: (move: Move) => boolean) => {
    const move =
      chosen.length < size && pool.find(candidate => isWanted(candidate) && !clashes(candidate, chosen, allowed));
    if (move) {
      chosen.push(move);
    }
  };

  const isStab = (move: Move) => isAttack(move) && pokemon.isOfType(move.type);
  add(isStab);
  if (SETUP_ROLES.includes(role)) {
    add(isSetup);
  }
  if (role.startsWith("Bulky") || SUPPORT_ROLES.includes(role)) {
    add(isRecovery);
  }
  if (role === "Bulky Support" || role === "Fast Support") {
    add(isHazard);
  } else {
    add(move => isAttack(move) && chosen.every(other => !isAttack(other) || other.type !== move.type));
  }
  for (let i = chosen.length; i < size; i++) {
    add(() => true);
  }
  // Some sets have two attacks of one type on purpose, such as Eruption and Fire Blast.
  for (const move of pool) {
    if (chosen.length < size && isAttack(move) && !chosen.includes(move) && move.id !== MoveId.SLEEP_TALK) {
      chosen.push(move);
    }
  }

  // Whatever is still missing was too early for its level, or clashed with the rest.
  const missing = moves.filter(moveId => !allowed.includes(moveId)).map(moveId => allMoves[moveId]);
  for (const move of picker.pickUnique(missing, missing.length)) {
    if (chosen.length >= size) {
      break;
    }
    const replacement = findWeakerMove(pokemon, move, chosen);
    if (replacement) {
      chosen.push(replacement);
    }
  }
  // A few sets do without an attack of their own type, such as Blissey with Seismic Toss.
  const needsStab = moves.some(moveId => allMoves[moveId] && isStab(allMoves[moveId]));
  const isComplete = chosen.length >= size - MAX_REPLACEMENTS && chosen.some(needsStab ? isStab : isAttack);
  return isComplete ? chosen.map(({ id }) => id) : null;
}

/** The strongest move of the same type and category that the Pokemon can have by now, such as Brick Break for Close Combat. */
function findWeakerMove(pokemon: Pokemon, move: Move | undefined, chosen: readonly Move[]): Move | undefined {
  if (!move || !isAttack(move)) {
    return;
  }
  const levelMoves = pokemon.getLevelMoves(1, true, false, true).map(([, moveId]) => moveId);
  const tms = (speciesTmMoves[pokemon.species.speciesId] ?? []).filter(tm => typeof tm === "number");
  return [...new Set<MoveId>([...levelMoves, ...tms])]
    .map(moveId => allMoves[moveId])
    .filter(
      other =>
        other.type === move.type
        && other.category === move.category
        && other.power > 0
        && other.power < move.power
        && !other.hasAttr("RechargeAttr")
        && !other.isChargingMove()
        && !chosen.includes(other)
        && !clashes(other, chosen, [])
        && isMoveAllowed(pokemon, other.id),
    )
    .sort((a, b) => b.power - a.power || a.id - b.id)[0];
}

/** Whether a move adds nothing to those that are already there. */
function clashes(move: Move, chosen: readonly Move[], pool: readonly MoveId[]): boolean {
  if (chosen.includes(move)) {
    return true;
  }
  // Rest and Sleep Talk only come as a pair
  if (move.id === MoveId.SLEEP_TALK) {
    return !chosen.some(({ id }) => id === MoveId.REST);
  }
  if (move.id === MoveId.REST && pool.includes(MoveId.SLEEP_TALK) && chosen.length === MAX_MOVES - 1) {
    return true;
  }
  return chosen.some(
    other =>
      (isAttack(move) && isAttack(other) && move.type === other.type && move.category === other.category)
      || (isSetup(move) && isSetup(other))
      || (isRecovery(move) && isRecovery(other))
      || (inflictsStatus(move) && inflictsStatus(other)),
  );
}

/** Moves that throw the user away, which are never fair against a team that cannot be replaced. */
function tradesUser(move: Move): boolean {
  return move.hasAttr("SacrificialAttr") || move.hasAttr("SacrificialAttrOnHit") || move.hasAttr("DestinyBondAttr");
}

function isAttack(move: Move): boolean {
  return move.category !== MoveCategory.STATUS;
}

function isSetup(move: Move): boolean {
  return !isAttack(move) && move.getAttrs("StatStageChangeAttr").some(attr => attr.selfTarget && attr.stages > 0);
}

function isRecovery(move: Move): boolean {
  return !isAttack(move) && move.hasAttr("HealAttr");
}

function isHazard(move: Move): boolean {
  return move.hasAttr("AddArenaTrapTagAttr");
}

function inflictsStatus(move: Move): boolean {
  return !isAttack(move) && move.hasAttr("StatusEffectAttr");
}
