/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allMoves } from "#data/data-lists";
import { MoveCategory } from "#enums/move-category";
import type { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { EnemyPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { canLearnMove, getSpeciesSets, isMoveAllowed, tradesUser } from "#pokelocke/content/competitive-sets";
import { getFinalForm } from "#pokelocke/content/species-pools";
import {
  getWantedMoves,
  HAZARD_BADGES,
  HAZARDS,
  PLAYSTYLES,
  type Playstyle,
  type PlaystyleId,
  WEATHER_USES,
} from "#pokelocke/run/playstyles";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";
import type { Move } from "#types/move-types";

/** Without this many species to choose from, a playstyle would be one in name only. */
const MIN_FITTING_SPECIES = 3;
const MAX_MOVES = 4;
/** Everybody keeps this many attacks, so that Taunt or an immunity does not leave them helpless. */
const MIN_ATTACKS = 2;

function getAbilities(speciesId: SpeciesId) {
  const { ability1, ability2, abilityHidden } = getFinalForm(speciesId);
  return [ability1, ability2, abilityHidden];
}

/** Whether a species, fully evolved, is somebody that you would put on such a team. */
export function fitsPlaystyle(speciesId: SpeciesId, { moves, weatherType }: Playstyle): boolean {
  const sets = getSpeciesSets(getFinalForm(speciesId).speciesId)?.sets ?? [];
  const weather = weatherType === undefined ? undefined : WEATHER_USES[weatherType];
  if (weather) {
    return (
      getAbilities(speciesId).some(id => weather.setters.includes(id) || weather.abilities.includes(id))
      || sets.some(set => set.moves.some(moveId => weather.moves.includes(moveId)))
    );
  }
  return moves.length === 0 || sets.some(set => moves.every(list => list.some(moveId => set.moves.includes(moveId))));
}

/** How well a species, fully evolved, does what the first Pokemon of the team has to do. */
function rateLead(speciesId: SpeciesId, { leadMoves, weatherType }: Playstyle): number {
  if (
    weatherType !== undefined
    && getAbilities(speciesId).some(id => WEATHER_USES[weatherType]?.setters.includes(id))
  ) {
    return 2;
  }
  const finalId = getFinalForm(speciesId).speciesId;
  return leadMoves[0]?.some(moveId => canLearnMove(finalId, moveId)) ? 1 : 0;
}

/** Pick one of the playstyles that there are enough species for. */
export function pickPlaystyle(
  picker: SeededPicker,
  options: readonly PlaystyleId[],
  pool: readonly SpeciesId[],
): PlaystyleId {
  const possible = options.filter(
    id => pool.filter(speciesId => fitsPlaystyle(speciesId, PLAYSTYLES[id])).length >= MIN_FITTING_SPECIES,
  );
  return possible.length > 0 ? picker.pick(possible) : "balanced";
}

/**
 * Pick a team for a playstyle, ace last. The ace of a trainer always stays, and so does whoever of their
 * usual team fits in. Everybody else makes way for a species that suits the plan.
 */
export function pickPlaystyleTeam(
  picker: SeededPicker,
  style: Playstyle,
  signatures: readonly SpeciesId[],
  pool: readonly SpeciesId[],
  size: number,
): SpeciesId[] {
  const fits = (speciesId: SpeciesId) => fitsPlaystyle(speciesId, style);
  const shuffled = picker.pickUnique(pool, pool.length);
  const ace = signatures.at(-1) ?? shuffled.find(fits) ?? shuffled[0];
  const usual = signatures.slice(0, -1);
  const candidates = [
    ...usual.filter(fits),
    ...shuffled.filter(fits),
    ...usual.filter(speciesId => !fits(speciesId)),
    ...shuffled.filter(speciesId => !fits(speciesId)),
  ].filter(speciesId => speciesId !== ace);
  const others = [...new Set(candidates)].slice(0, size - 1);

  if (style.leadMoves.length > 0 && others.length > 0) {
    const pickLead = (from: readonly SpeciesId[]) =>
      from.reduce((best, id) => (rateLead(id, style) > rateLead(best, style) ? id : best));
    let lead = pickLead(others);
    const better = pickLead([lead, ...candidates]);
    if (better !== lead) {
      // Somebody has to bring the weather or the hazards.
      others[others.length - 1] = better;
      lead = better;
    }
    others.splice(others.indexOf(lead), 1);
    others.unshift(lead);
  }
  return [...others, ace];
}

/** From this team size on, somebody else can bring the weather back once the first Pokemon is gone. */
const MIN_TEAM_FOR_BACKUP = 4;

/** Whether a member of a weather team, ace last, should know the move for it. */
export function bringsWeather(index: number, teamSize: number): boolean {
  return index === 0 || (teamSize >= MIN_TEAM_FOR_BACKUP && index === teamSize >> 1);
}

/**
 * Give a boss's Pokemon the ability and the moves that its team relies on, if it can have them by now.
 * @param isBringer - Whether it has to bring the weather, on a team that relies on that
 */
export function teachPlaystyle(
  enemy: EnemyPokemon,
  picker: SeededPicker,
  style: Playstyle,
  isLead: boolean,
  isBringer: boolean,
  hasSet: boolean,
  badges: number,
): void {
  const weather = style.weatherType === undefined ? undefined : WEATHER_USES[style.weatherType];
  if (weather) {
    const { ability1, ability2, abilityHidden } = enemy.getSpeciesForm(true);
    const abilities = [ability1, ability2, abilityHidden];
    const wanted = [...weather.setters, ...weather.abilities].find(id => abilities.includes(id));
    if (wanted !== undefined) {
      enemy.abilityIndex = abilities.indexOf(wanted);
      if (weather.setters.includes(wanted)) {
        dropUnfairMoves(enemy, badges);
        return;
      }
    }
  }
  dropUnfairMoves(enemy, badges);
  if (weather) {
    if (isBringer) {
      // The level does not matter: weather is as fair early on as later, and a rain team without rain is none.
      teachOneOf(enemy, picker, style.leadMoves[0], style.leadMoves[0], true);
    }
    return;
  }
  // A real set is fine as it is, except that whoever comes out first has a job to do.
  if (hasSet && (!isLead || style.leadMoves.length === 0)) {
    return;
  }
  const wantedMoves = getWantedMoves(style, isLead);
  for (const list of hasSet ? wantedMoves.slice(0, 1) : wantedMoves) {
    teachOneOf(enemy, picker, list, wantedMoves.flat());
  }
}

/**
 * Explosion and the like have to stay rare, and there is no answer to hazards early on.
 * Bosses know the strongest other attack that they can have instead.
 */
function dropUnfairMoves(enemy: EnemyPokemon, badges: number): void {
  const kept = enemy.moveset.filter(
    pokemonMove =>
      !tradesUser(pokemonMove.getMove()) && (badges >= HAZARD_BADGES || !HAZARDS.includes(pokemonMove.moveId)),
  );
  if (kept.length === enemy.moveset.length) {
    return;
  }
  const [best] = enemy
    .getLevelMoves(1, true, false, true)
    .map(([, moveId]) => allMoves[moveId])
    .filter(move => isAttack(move) && isMoveAllowed(enemy, move.id) && kept.every(({ moveId }) => moveId !== move.id))
    .sort((a, b) => b.power - a.power || a.id - b.id);
  enemy.moveset = [...kept, ...(best ? [new PokemonMove(best.id)] : [])];
}

function teachOneOf(
  enemy: EnemyPokemon,
  picker: SeededPicker,
  list: readonly MoveId[],
  wanted: readonly MoveId[],
  isAnyLevel = false,
): void {
  const moves = enemy.moveset.map(pokemonMove => pokemonMove.getMove());
  if (moves.some(({ id }) => list.includes(id))) {
    return;
  }
  const { speciesId } = isAnyLevel ? getFinalForm(enemy.species.speciesId) : enemy.species;
  const options = list.filter(
    moveId =>
      canLearnMove(speciesId, moveId)
      && (isAnyLevel || isMoveAllowed(enemy, moveId))
      && suitsAttacks(allMoves[moveId], enemy, moves),
  );
  if (options.length === 0) {
    return;
  }
  // The lists start with the best moves.
  const move = new PokemonMove(picker.pick(options.slice(0, 2)));
  if (moves.length < MAX_MOVES) {
    enemy.moveset = [...enemy.moveset, move];
    return;
  }

  const attacks = moves.filter(isAttack);
  const rate = (other: Move) =>
    isAttack(other)
      ? other.power * (enemy.isOfType(other.type) ? 1.5 : 1) * (other.accuracy < 0 ? 1 : other.accuracy / 100)
      : 0;
  const [worst] = moves
    .filter(other => !wanted.includes(other.id) && (!isAttack(other) || attacks.length > MIN_ATTACKS))
    .sort((a, b) => rate(a) - rate(b));
  if (worst) {
    enemy.moveset = enemy.moveset.map(other => (other.moveId === worst.id ? move : other));
  }
}

const isAttack = (move: Move) => move.category !== MoveCategory.STATUS;

/** Whether boosting its stats with this move, if it does that, helps the attacks that a Pokemon has. */
function suitsAttacks(move: Move, enemy: EnemyPokemon, moves: readonly Move[]): boolean {
  const boosted: readonly Stat[] = move
    .getAttrs("StatStageChangeAttr")
    .filter(attr => attr.selfTarget && attr.stages > 0)
    .flatMap(attr => attr.stats);
  const helps = (stat: Stat, category: MoveCategory) =>
    boosted.includes(stat) && moves.filter(other => other.category === category).length >= MIN_ATTACKS;
  return (
    isAttack(move)
    || (!boosted.includes(Stat.ATK) && !boosted.includes(Stat.SPATK))
    || (enemy.getStat(Stat.ATK, false) >= enemy.getStat(Stat.SPATK, false)
      ? helps(Stat.ATK, MoveCategory.PHYSICAL)
      : helps(Stat.SPATK, MoveCategory.SPECIAL))
  );
}
