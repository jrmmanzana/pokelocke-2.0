/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { toTitleCase } from "#utils/strings";

/** A goal that permanently adds a species to the starter list. Progress adds up across every run. */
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

const catchType = (type: PokemonType, goal: number): Goal => ({
  counter: `caught-type-${type}`,
  goal,
  description: `Catch ${goal} ${typeName(type)} types`,
});
const clear = (nodeId: string, place: string): Goal => ({
  counter: `clear-${nodeId}`,
  goal: 1,
  description: `Beat ${place}`,
});
const firstWin: Goal = { counter: "clear-champion", goal: 1, description: "Win a run" };

// Every legendary takes a win in a run where the player caught a legendary, and more.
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

const GOALS: readonly [speciesId: SpeciesId, goal: Goal][] = [
  // Strong but ordinary species
  [S.POLIWAG, catchType(T.WATER, 3)],
  [S.ARON, catchType(T.STEEL, 3)],
  [S.RIOLU, clear("gym-3", "gym 3")],
  [S.LARVITAR, clear("evil-team", "the evil team")],
  [S.DRATINI, { counter: "reach-elite-four", goal: 1, description: "Reach the Elite Four" }],
  [S.BELDUM, firstWin],

  // Kanto and Johto
  [S.ARTICUNO, startWith(T.ICE, 3)],
  [S.ZAPDOS, teamOf(T.FLYING)],
  [S.MOLTRES, startWith(T.FIRE, 3)],
  [S.MEWTWO, winLosing(1)],
  [S.MEW, wins(10)],
  [S.RAIKOU, startWith(T.ELECTRIC, 3)],
  [S.ENTEI, teamOf(T.FIRE)],
  [S.SUICUNE, startWith(T.WATER, 3)],
  [S.LUGIA, teamOf(T.FLYING, 3)],
  [S.HO_OH, startWith(T.FIRE, 1)],
  [S.CELEBI, startWith(T.GRASS, 1)],

  // Hoenn
  [S.REGIROCK, startWith(T.ROCK, 3)],
  [S.REGICE, teamOf(T.ICE, 3)],
  [S.REGISTEEL, startWith(T.STEEL, 3)],
  [S.LATIAS, startTwice(T.DRAGON)],
  [S.LATIOS, teamOf(T.DRAGON, 3)],
  [S.KYOGRE, startWith(T.WATER, 1)],
  [S.GROUDON, startWith(T.GROUND, 1)],
  [S.RAYQUAZA, startWith(T.FLYING, 1)],
  [S.JIRACHI, startWith(T.STEEL, 1)],
  [S.DEOXYS, teamOf(T.PSYCHIC, 3)],

  // Sinnoh
  [S.UXIE, startWith(T.PSYCHIC, 3)],
  [S.MESPRIT, teamOf(T.PSYCHIC)],
  [S.AZELF, startTwice(T.PSYCHIC)],
  [S.DIALGA, wins(3)],
  [S.PALKIA, wins(4)],
  [S.HEATRAN, teamOf(T.STEEL, 3)],
  [S.REGIGIGAS, startWith(T.NORMAL, 1)],
  [S.GIRATINA, startWith(T.GHOST, 1)],
  [S.CRESSELIA, winWithLegendary(T.PSYCHIC)],
  [S.PHIONE, startWith(T.WATER)],
  [S.MANAPHY, teamOf(T.WATER, 3)],
  [S.DARKRAI, teamOf(T.DARK, 3)],
  [S.SHAYMIN, teamOf(T.GRASS, 3)],
  [S.ARCEUS, winLosing(0)],

  // Unova
  [S.VICTINI, wins(2)],
  [S.COBALION, startTwice(T.FIGHTING)],
  [S.TERRAKION, startTwice(T.ROCK)],
  [S.VIRIZION, startWith(T.GRASS, 3)],
  [S.TORNADUS, startWith(T.FLYING, 3)],
  [S.THUNDURUS, startTwice(T.FLYING)],
  [S.RESHIRAM, startWith(T.DRAGON, 1)],
  [S.ZEKROM, fullTeamOf(T.DRAGON)],
  [S.LANDORUS, startTwice(T.GROUND)],
  [S.KYUREM, startWith(T.ICE, 1)],
  [S.KELDEO, teamOf(T.WATER)],
  [S.MELOETTA, teamOf(T.NORMAL, 3)],
  [S.GENESECT, teamOf(T.BUG, 3)],

  // Kalos
  [S.XERNEAS, startWith(T.FAIRY, 1)],
  [S.YVELTAL, startWith(T.DARK, 1)],
  [S.ZYGARDE, teamOf(T.GROUND, 3)],
  [S.DIANCIE, startWith(T.ROCK, 1)],
  [S.HOOPA, teamOf(T.GHOST, 3)],
  [S.VOLCANION, teamOf(T.FIRE, 3)],
  [S.ETERNAL_FLOETTE, startWith(T.FAIRY)],

  // Alola
  [S.TYPE_NULL, winWithLegendary(T.NORMAL)],
  [S.TAPU_KOKO, winWithLegendary(T.ELECTRIC)],
  [S.TAPU_LELE, teamOf(T.FAIRY)],
  [S.TAPU_BULU, teamOf(T.GRASS)],
  [S.TAPU_FINI, winWithLegendary(T.WATER)],
  [S.COSMOG, startWith(T.PSYCHIC)],
  [S.NIHILEGO, startWith(T.POISON, 3)],
  [S.BUZZWOLE, teamOf(T.BUG)],
  [S.PHEROMOSA, winWithLegendary(T.BUG)],
  [S.XURKITREE, startWith(T.ELECTRIC)],
  [S.CELESTEELA, winWithLegendary(T.STEEL)],
  [S.KARTANA, teamOf(T.STEEL)],
  [S.GUZZLORD, winWithLegendary(T.DRAGON)],
  [S.NECROZMA, startWith(T.PSYCHIC, 1)],
  [S.MAGEARNA, teamOf(T.FAIRY, 3)],
  [S.MARSHADOW, startTwice(T.GHOST)],
  [S.POIPOLE, startWith(T.POISON)],
  [S.STAKATAKA, winWithLegendary(T.ROCK)],
  [S.BLACEPHALON, winWithLegendary(T.GHOST)],
  [S.ZERAORA, teamOf(T.ELECTRIC, 3)],
  [S.MELTAN, startWith(T.STEEL)],

  // Galar and Hisui
  [S.ZACIAN, fullTeamOf(T.FAIRY)],
  [S.ZAMAZENTA, startWith(T.FIGHTING, 1)],
  [S.ETERNATUS, winLosing(2)],
  [S.KUBFU, startWith(T.FIGHTING)],
  [S.ZARUDE, startTwice(T.DARK)],
  [S.REGIELEKI, teamOf(T.ELECTRIC)],
  [S.REGIDRAGO, teamOf(T.DRAGON)],
  [S.GLASTRIER, startTwice(T.ICE)],
  [S.SPECTRIER, startWith(T.GHOST, 3)],
  [S.CALYREX, fullTeamOf(T.PSYCHIC)],
  [S.ENAMORUS, startWith(T.FAIRY, 3)],
  [S.GALAR_ARTICUNO, winWithLegendary(T.FLYING)],
  [S.GALAR_ZAPDOS, startWith(T.FIGHTING, 3)],
  [S.GALAR_MOLTRES, startWith(T.DARK, 3)],

  // Paldea
  [S.GREAT_TUSK, teamOf(T.GROUND)],
  [S.SCREAM_TAIL, winWithLegendary(T.FAIRY)],
  [S.BRUTE_BONNET, winWithLegendary(T.GRASS)],
  [S.FLUTTER_MANE, teamOf(T.GHOST)],
  [S.SLITHER_WING, startWith(T.BUG, 3)],
  [S.SANDY_SHOCKS, winWithLegendary(T.GROUND)],
  [S.IRON_TREADS, startWith(T.GROUND, 3)],
  [S.IRON_BUNDLE, winWithLegendary(T.ICE)],
  [S.IRON_HANDS, teamOf(T.FIGHTING)],
  [S.IRON_JUGULIS, teamOf(T.DARK)],
  [S.IRON_MOTH, winWithLegendary(T.FIRE)],
  [S.IRON_THORNS, teamOf(T.ROCK)],
  [S.WO_CHIEN, winWithLegendary(T.DARK)],
  [S.CHIEN_PAO, teamOf(T.ICE)],
  [S.TING_LU, startWith(T.DARK)],
  [S.CHI_YU, startWith(T.FIRE)],
  [S.ROARING_MOON, startWith(T.DRAGON, 3)],
  [S.IRON_VALIANT, startTwice(T.FAIRY)],
  [S.KORAIDON, teamOf(T.FIGHTING, 3)],
  [S.MIRAIDON, startWith(T.ELECTRIC, 1)],
  [S.WALKING_WAKE, startTwice(T.WATER)],
  [S.IRON_LEAVES, startTwice(T.GRASS)],
  [S.OKIDOGI, winWithLegendary(T.FIGHTING)],
  [S.MUNKIDORI, winWithLegendary(T.POISON)],
  [S.FEZANDIPITI, teamOf(T.POISON)],
  [S.OGERPON, startWith(T.GRASS)],
  [S.GOUGING_FIRE, startTwice(T.FIRE)],
  [S.RAGING_BOLT, startTwice(T.ELECTRIC)],
  [S.IRON_BOULDER, teamOf(T.ROCK, 3)],
  [S.IRON_CROWN, startTwice(T.STEEL)],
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
