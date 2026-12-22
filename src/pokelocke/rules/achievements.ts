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

const typeName = (type: PokemonType) => toTitleCase(PokemonType[type]);
const times = (count: number, one: string, many: string) => (count === 1 ? one : `${many} ${count} times`);

const catchType = (type: PokemonType, goal: number): Goal => ({
  counter: `caught-type-${type}`,
  goal,
  description: `Catch ${goal} ${typeName(type)} types`,
});
const beatType = (type: PokemonType, goal: number): Goal => ({
  counter: `beat-type-${type}`,
  goal,
  description: `Beat ${goal} ${typeName(type)} gym${goal === 1 ? "" : "s"} or Elite Four members`,
});
const winWith = (type: PokemonType): Goal => ({
  counter: `win-type-${type}`,
  goal: 1,
  description: `Win a run started with a ${typeName(type)} type`,
});
const clear = (nodeId: string, place: string): Goal => ({
  counter: `clear-${nodeId}`,
  goal: 1,
  description: `Beat ${place}`,
});
const evilTeams = (goal: number): Goal => ({
  counter: "clear-evil-team",
  goal,
  description: times(goal, "Beat the evil team", "Beat the evil team"),
});
const eliteFour = (goal: number): Goal => ({
  counter: "reach-elite-four",
  goal,
  description: times(goal, "Reach the Elite Four", "Reach the Elite Four"),
});
const wins = (goal: number): Goal => ({
  counter: "clear-champion",
  goal,
  description: goal === 1 ? "Win a run" : `Win ${goal} runs`,
});
const flawless = (goal: number): Goal => ({
  counter: "flawless-badges",
  goal,
  description: `Earn ${goal} badge${goal === 1 ? "" : "s"} in one run without losing anyone`,
});
const winLosing = (losses: number): Goal => ({
  counter: `win-losing-${losses}`,
  goal: 1,
  description: losses === 0 ? "Win a run without losing anyone" : `Win a run losing at most ${losses} Pokemon`,
});
const catches = (goal: number): Goal => ({ counter: "caught-total", goal, description: `Catch ${goal} Pokemon` });
const eggs = (goal: number): Goal => ({ counter: "eggs-hatched", goal, description: `Hatch ${goal} eggs` });

/** Loss limits that {@linkcode winLosing} goals exist for. */
export const WIN_LOSS_LIMITS: readonly number[] = [0, 1, 2, 3, 4, 6, 8];

const T = PokemonType;
const S = SpeciesId;

const GOALS: readonly [speciesId: SpeciesId, goal: Goal][] = [
  // Strong but ordinary species
  [S.POLIWAG, catchType(T.WATER, 3)],
  [S.ARON, catchType(T.STEEL, 3)],
  [S.RIOLU, clear("gym-3", "gym 3")],
  [S.LARVITAR, evilTeams(1)],
  [S.DRATINI, eliteFour(1)],
  [S.BELDUM, wins(1)],

  // Kanto and Johto
  [S.ARTICUNO, catchType(T.ICE, 4)],
  [S.ZAPDOS, catchType(T.ELECTRIC, 5)],
  [S.MOLTRES, catchType(T.FIRE, 5)],
  [S.MEWTWO, winWith(T.PSYCHIC)],
  [S.MEW, catches(100)],
  [S.RAIKOU, beatType(T.ELECTRIC, 2)],
  [S.ENTEI, beatType(T.FIRE, 2)],
  [S.SUICUNE, beatType(T.WATER, 2)],
  [S.LUGIA, winWith(T.FLYING)],
  [S.HO_OH, winWith(T.FIRE)],
  [S.CELEBI, eggs(5)],

  // Hoenn
  [S.REGIROCK, catchType(T.ROCK, 4)],
  [S.REGICE, beatType(T.ICE, 1)],
  [S.REGISTEEL, catchType(T.STEEL, 5)],
  [S.LATIAS, catchType(T.DRAGON, 3)],
  [S.LATIOS, beatType(T.DRAGON, 1)],
  [S.KYOGRE, winWith(T.WATER)],
  [S.GROUDON, winWith(T.GROUND)],
  [S.RAYQUAZA, winWith(T.DRAGON)],
  [S.JIRACHI, eggs(10)],
  [S.DEOXYS, beatType(T.PSYCHIC, 3)],

  // Sinnoh
  [S.UXIE, catchType(T.PSYCHIC, 4)],
  [S.MESPRIT, catchType(T.PSYCHIC, 6)],
  [S.AZELF, catchType(T.PSYCHIC, 8)],
  [S.DIALGA, wins(3)],
  [S.PALKIA, wins(4)],
  [S.HEATRAN, catchType(T.FIRE, 8)],
  [S.REGIGIGAS, winWith(T.NORMAL)],
  [S.GIRATINA, winWith(T.GHOST)],
  [S.CRESSELIA, beatType(T.PSYCHIC, 1)],
  [S.PHIONE, catchType(T.WATER, 6)],
  [S.MANAPHY, catchType(T.WATER, 12)],
  [S.DARKRAI, winWith(T.DARK)],
  [S.SHAYMIN, catchType(T.GRASS, 10)],
  [S.ARCEUS, winLosing(0)],

  // Unova
  [S.VICTINI, wins(2)],
  [S.COBALION, beatType(T.STEEL, 1)],
  [S.TERRAKION, beatType(T.ROCK, 1)],
  [S.VIRIZION, beatType(T.GRASS, 1)],
  [S.TORNADUS, catchType(T.FLYING, 6)],
  [S.THUNDURUS, catchType(T.ELECTRIC, 8)],
  [S.RESHIRAM, winLosing(3)],
  [S.ZEKROM, winLosing(4)],
  [S.LANDORUS, catchType(T.GROUND, 8)],
  [S.KYUREM, winWith(T.ICE)],
  [S.KELDEO, beatType(T.WATER, 3)],
  [S.MELOETTA, catchType(T.NORMAL, 10)],
  [S.GENESECT, winWith(T.BUG)],

  // Kalos
  [S.XERNEAS, winWith(T.FAIRY)],
  [S.YVELTAL, winLosing(6)],
  [S.ZYGARDE, flawless(5)],
  [S.DIANCIE, catchType(T.ROCK, 8)],
  [S.HOOPA, eggs(15)],
  [S.VOLCANION, beatType(T.FIRE, 3)],
  [S.ETERNAL_FLOETTE, catchType(T.FAIRY, 4)],

  // Alola
  [S.TYPE_NULL, evilTeams(2)],
  [S.TAPU_KOKO, beatType(T.ELECTRIC, 1)],
  [S.TAPU_LELE, beatType(T.FAIRY, 1)],
  [S.TAPU_BULU, catchType(T.GRASS, 6)],
  [S.TAPU_FINI, beatType(T.WATER, 1)],
  [S.COSMOG, eggs(3)],
  [S.NIHILEGO, catchType(T.POISON, 6)],
  [S.BUZZWOLE, catchType(T.BUG, 6)],
  [S.PHEROMOSA, catchType(T.BUG, 9)],
  [S.XURKITREE, beatType(T.ELECTRIC, 3)],
  [S.CELESTEELA, catchType(T.FLYING, 10)],
  [S.KARTANA, beatType(T.GRASS, 2)],
  [S.GUZZLORD, catchType(T.DARK, 8)],
  [S.NECROZMA, flawless(6)],
  [S.MAGEARNA, winWith(T.STEEL)],
  [S.MARSHADOW, catchType(T.GHOST, 6)],
  [S.POIPOLE, catchType(T.POISON, 3)],
  [S.STAKATAKA, beatType(T.ROCK, 2)],
  [S.BLACEPHALON, catchType(T.GHOST, 4)],
  [S.ZERAORA, winWith(T.ELECTRIC)],
  [S.MELTAN, catchType(T.STEEL, 7)],

  // Galar and Hisui
  [S.ZACIAN, winLosing(1)],
  [S.ZAMAZENTA, winLosing(2)],
  [S.ETERNATUS, winWith(T.POISON)],
  [S.KUBFU, catchType(T.FIGHTING, 3)],
  [S.ZARUDE, beatType(T.GRASS, 3)],
  [S.REGIELEKI, catchType(T.ELECTRIC, 11)],
  [S.REGIDRAGO, catchType(T.DRAGON, 6)],
  [S.GLASTRIER, catchType(T.ICE, 7)],
  [S.SPECTRIER, beatType(T.GHOST, 1)],
  [S.CALYREX, flawless(7)],
  [S.ENAMORUS, catchType(T.FAIRY, 7)],
  [S.GALAR_ARTICUNO, beatType(T.ICE, 2)],
  [S.GALAR_ZAPDOS, beatType(T.FLYING, 1)],
  [S.GALAR_MOLTRES, beatType(T.DARK, 1)],

  // Paldea
  [S.GREAT_TUSK, beatType(T.GROUND, 1)],
  [S.SCREAM_TAIL, beatType(T.FAIRY, 2)],
  [S.BRUTE_BONNET, catchType(T.GRASS, 14)],
  [S.FLUTTER_MANE, beatType(T.GHOST, 3)],
  [S.SLITHER_WING, beatType(T.BUG, 1)],
  [S.SANDY_SHOCKS, beatType(T.GROUND, 2)],
  [S.IRON_TREADS, beatType(T.STEEL, 2)],
  [S.IRON_BUNDLE, beatType(T.ICE, 3)],
  [S.IRON_HANDS, beatType(T.FIGHTING, 1)],
  [S.IRON_JUGULIS, beatType(T.DARK, 2)],
  [S.IRON_MOTH, beatType(T.POISON, 1)],
  [S.IRON_THORNS, catchType(T.ROCK, 11)],
  [S.WO_CHIEN, flawless(1)],
  [S.CHIEN_PAO, flawless(2)],
  [S.TING_LU, flawless(3)],
  [S.CHI_YU, flawless(4)],
  [S.ROARING_MOON, beatType(T.DRAGON, 3)],
  [S.IRON_VALIANT, beatType(T.FIGHTING, 3)],
  [S.KORAIDON, winWith(T.FIGHTING)],
  [S.MIRAIDON, flawless(8)],
  [S.WALKING_WAKE, beatType(T.WATER, 4)],
  [S.IRON_LEAVES, winWith(T.GRASS)],
  [S.OKIDOGI, beatType(T.POISON, 2)],
  [S.MUNKIDORI, catchType(T.POISON, 9)],
  [S.FEZANDIPITI, catchType(T.FAIRY, 10)],
  [S.OGERPON, eliteFour(3)],
  [S.GOUGING_FIRE, beatType(T.FIRE, 4)],
  [S.RAGING_BOLT, beatType(T.ELECTRIC, 4)],
  [S.IRON_BOULDER, winWith(T.ROCK)],
  [S.IRON_CROWN, beatType(T.STEEL, 3)],
  [S.TERAPAGOS, wins(5)],
  [S.PECHARUNT, evilTeams(3)],
  [S.BLOODMOON_URSALUNA, catchType(T.GROUND, 5)],
];

export const POKELOCKE_ACHIEVEMENTS: readonly PokelockeAchievement[] = GOALS.map(([speciesId, goal]) => ({
  speciesId,
  ...goal,
}));

export function getAchievementFor(speciesId: SpeciesId): PokelockeAchievement | null {
  return POKELOCKE_ACHIEVEMENTS.find(achievement => achievement.speciesId === speciesId) ?? null;
}
