/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { toTitleCase } from "#utils/strings";

/** A goal that adds a species to the starter list. Progress adds up across every run. */
export interface PokelockeAchievement {
  speciesId: SpeciesId;
  /** Key into `achievementProgress`. */
  counter: string;
  goal: number;
  description: string;
}

type Goal = Omit<PokelockeAchievement, "speciesId">;

/** How few losses a win may have for the goals that ask for that. */
export const LEGEND_LOSS_LIMITS = [0, 1, 2, 3] as const;
type LossLimit = (typeof LEGEND_LOSS_LIMITS)[number];
/** How many of the winning team have to share a type for the goals that ask for that. */
export const THEMED_TEAM_SIZE = 4;

const typeName = (type: PokemonType) => toTitleCase(PokemonType[type]);
const aType = (type: PokemonType) => `${/^[EI]/.test(typeName(type)) ? "an" : "a"} ${typeName(type)} type`;

// Every goal takes a win in a run where the player caught a legendary, and more.
const losing = (losses: number) => (losses === 0 ? "without losing anyone" : `losing at most ${losses} Pokemon`);
const legendWin = (counter: string, condition: string, goal = 1): Goal => ({
  counter: `legend-${counter}`,
  goal,
  description: `Catch a legendary and win ${condition}`,
});
const wins = (goal: number) => legendWin("wins", `the run, ${goal} times`, goal);
const winLosing = (losses: number) => legendWin(`losing-${losses}`, `the run ${losing(losses)}`);
const startWith = (type: PokemonType, losses?: LossLimit) =>
  legendWin(
    `start-${type}${losses === undefined ? "" : `-losing-${losses}`}`,
    `a run started with ${aType(type)}${losses === undefined ? "" : `, ${losing(losses)}`}`,
  );
const startTwice = (type: PokemonType) => legendWin(`start-${type}`, `a run started with ${aType(type)}, twice`, 2);
const teamOf = (type: PokemonType, losses?: LossLimit) =>
  legendWin(
    `team-${type}${losses === undefined ? "" : `-losing-${losses}`}`,
    `with ${THEMED_TEAM_SIZE} ${typeName(type)} types on your team${losses === undefined ? "" : `, ${losing(losses)}`}`,
  );
const fullTeamOf = (type: PokemonType) => legendWin(`full-team-${type}`, `with a full team of ${typeName(type)} types`);
const winWithLegendary = (type: PokemonType): Goal => ({
  counter: `legend-of-type-${type}`,
  goal: 1,
  description: `Catch ${aType(type)} legendary and win with it on your team`,
});

const T = PokemonType;
const S = SpeciesId;

/** Only for species that never appear in the wild. All others just have to be caught. */
const GOALS: readonly [speciesId: SpeciesId, goal: Goal][] = [
  // Kanto and Johto
  [S.MEW, wins(10)],
  [S.CELEBI, startWith(T.GRASS, 1)],

  // Hoenn
  [S.JIRACHI, startWith(T.STEEL, 1)],
  [S.DEOXYS, teamOf(T.PSYCHIC, 3)],

  // Sinnoh
  [S.PHIONE, startWith(T.WATER)],
  [S.MANAPHY, teamOf(T.WATER, 3)],
  [S.DARKRAI, teamOf(T.DARK, 3)],
  [S.SHAYMIN, teamOf(T.GRASS, 3)],
  [S.ARCEUS, winLosing(0)],

  // Unova
  [S.VICTINI, wins(2)],
  [S.KELDEO, teamOf(T.WATER)],
  [S.MELOETTA, teamOf(T.NORMAL, 3)],
  [S.GENESECT, teamOf(T.BUG, 3)],

  // Kalos
  [S.DIANCIE, startWith(T.ROCK, 1)],
  [S.HOOPA, teamOf(T.GHOST, 3)],
  [S.VOLCANION, teamOf(T.FIRE, 3)],
  [S.ETERNAL_FLOETTE, startWith(T.FAIRY)],

  // Alola
  [S.MAGEARNA, teamOf(T.FAIRY, 3)],
  [S.MARSHADOW, startTwice(T.GHOST)],
  [S.POIPOLE, startWith(T.POISON)],
  [S.ZERAORA, teamOf(T.ELECTRIC, 3)],
  [S.MELTAN, startWith(T.STEEL)],

  // Galar and Hisui
  [S.ETERNATUS, winLosing(2)],
  [S.KUBFU, startWith(T.FIGHTING)],
  [S.ZARUDE, startTwice(T.DARK)],
  [S.CALYREX, fullTeamOf(T.PSYCHIC)],

  // Paldea
  [S.OKIDOGI, winWithLegendary(T.FIGHTING)],
  [S.MUNKIDORI, winWithLegendary(T.POISON)],
  [S.FEZANDIPITI, teamOf(T.POISON)],
  [S.OGERPON, startWith(T.GRASS)],
  [S.TERAPAGOS, wins(5)],
  [S.PECHARUNT, teamOf(T.POISON, 3)],
  [S.BLOODMOON_URSALUNA, startWith(T.GROUND)],
];

export const POKELOCKE_ACHIEVEMENTS: readonly PokelockeAchievement[] = GOALS.map(([speciesId, goal]) => ({
  speciesId,
  ...goal,
}));

export function getAchievementFor(speciesId: SpeciesId): PokelockeAchievement | null {
  return POKELOCKE_ACHIEVEMENTS.find(achievement => achievement.speciesId === speciesId) ?? null;
}
