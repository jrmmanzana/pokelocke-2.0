/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BiomeId } from "#enums/biome-id";
import { PokemonType } from "#enums/pokemon-type";
import { TrainerType } from "#enums/trainer-type";

export const GYM_LEADERS_BY_TYPE: Record<number, readonly TrainerType[]> = {
  [PokemonType.NORMAL]: [TrainerType.WHITNEY, TrainerType.NORMAN, TrainerType.CHEREN, TrainerType.LENORA],
  [PokemonType.FIGHTING]: [TrainerType.CHUCK, TrainerType.BRAWLY, TrainerType.MAYLENE, TrainerType.KORRINA],
  [PokemonType.FLYING]: [TrainerType.FALKNER, TrainerType.WINONA, TrainerType.SKYLA],
  [PokemonType.POISON]: [TrainerType.JANINE, TrainerType.ROXIE],
  [PokemonType.GROUND]: [TrainerType.CLAY, TrainerType.GIOVANNI],
  [PokemonType.ROCK]: [TrainerType.BROCK, TrainerType.ROXANNE, TrainerType.ROARK, TrainerType.GRANT],
  [PokemonType.BUG]: [TrainerType.BUGSY, TrainerType.BURGH, TrainerType.VIOLA],
  [PokemonType.GHOST]: [TrainerType.MORTY, TrainerType.FANTINA, TrainerType.ALLISTER],
  [PokemonType.STEEL]: [TrainerType.JASMINE, TrainerType.BYRON],
  [PokemonType.FIRE]: [TrainerType.BLAINE, TrainerType.FLANNERY, TrainerType.KABU],
  [PokemonType.WATER]: [TrainerType.MISTY, TrainerType.JUAN, TrainerType.CRASHER_WAKE, TrainerType.NESSA],
  [PokemonType.GRASS]: [TrainerType.ERIKA, TrainerType.GARDENIA, TrainerType.RAMOS, TrainerType.MILO],
  [PokemonType.ELECTRIC]: [TrainerType.LT_SURGE, TrainerType.WATTSON, TrainerType.ELESA, TrainerType.CLEMONT],
  [PokemonType.PSYCHIC]: [TrainerType.SABRINA, TrainerType.OLYMPIA],
  [PokemonType.ICE]: [TrainerType.PRYCE, TrainerType.CANDICE, TrainerType.BRYCEN, TrainerType.WULFRIC],
  [PokemonType.DRAGON]: [TrainerType.CLAIR, TrainerType.DRAYDEN, TrainerType.RAIHAN],
  [PokemonType.DARK]: [TrainerType.PIERS, TrainerType.MARNIE],
  [PokemonType.FAIRY]: [TrainerType.VALERIE, TrainerType.OPAL, TrainerType.BEDE],
};

export interface GymPair {
  type: PokemonType;
  leaders: readonly [TrainerType, TrainerType];
}

/** Leaders who share a gym and fight side by side. The game has names, sprites and lines for these pairs. */
export const GYM_PAIRS: readonly GymPair[] = [
  { type: PokemonType.PSYCHIC, leaders: [TrainerType.TATE, TrainerType.LIZA] },
  { type: PokemonType.DARK, leaders: [TrainerType.PIERS, TrainerType.MARNIE] },
];

export const ELITE_FOUR_BY_TYPE: Record<number, readonly TrainerType[]> = {
  [PokemonType.FIGHTING]: [TrainerType.BRUNO, TrainerType.MARSHAL, TrainerType.HALA],
  [PokemonType.FLYING]: [TrainerType.KAHILI],
  [PokemonType.POISON]: [TrainerType.KOGA],
  [PokemonType.GROUND]: [TrainerType.BERTHA, TrainerType.RIKA],
  [PokemonType.ROCK]: [TrainerType.OLIVIA],
  [PokemonType.BUG]: [TrainerType.AARON],
  [PokemonType.GHOST]: [TrainerType.AGATHA, TrainerType.PHOEBE, TrainerType.SHAUNTAL, TrainerType.ACEROLA],
  [PokemonType.STEEL]: [TrainerType.WIKSTROM, TrainerType.MOLAYNE, TrainerType.POPPY],
  [PokemonType.FIRE]: [TrainerType.FLINT, TrainerType.MALVA],
  [PokemonType.WATER]: [TrainerType.SIEBOLD],
  [PokemonType.PSYCHIC]: [TrainerType.WILL, TrainerType.LUCIAN, TrainerType.CAITLIN],
  [PokemonType.ICE]: [TrainerType.LORELEI, TrainerType.GLACIA],
  [PokemonType.DRAGON]: [TrainerType.DRAKE, TrainerType.DRASNA, TrainerType.HASSEL],
  [PokemonType.DARK]: [TrainerType.KAREN, TrainerType.SIDNEY, TrainerType.GRIMSLEY],
};

export const CHAMPIONS: readonly TrainerType[] = [
  TrainerType.BLUE,
  TrainerType.STEVEN,
  TrainerType.WALLACE,
  TrainerType.CYNTHIA,
  TrainerType.ALDER,
  TrainerType.IRIS,
  TrainerType.DIANTHA,
  TrainerType.LEON,
];

export interface EvilTeamProfile {
  name: string;
  grunt: TrainerType;
  admins: readonly TrainerType[];
  boss: TrainerType;
  /** The champion who comes to help against them. */
  champion: TrainerType;
  types: readonly PokemonType[];
  biome: BiomeId;
}

export const EVIL_TEAMS: readonly EvilTeamProfile[] = [
  {
    name: "Team Rocket",
    grunt: TrainerType.ROCKET_GRUNT,
    admins: [TrainerType.ARCHER, TrainerType.ARIANA, TrainerType.PROTON, TrainerType.PETREL],
    boss: TrainerType.ROCKET_BOSS_GIOVANNI_1,
    champion: TrainerType.LANCE,
    types: [PokemonType.POISON, PokemonType.GROUND, PokemonType.DARK],
    biome: BiomeId.SLUM,
  },
  {
    name: "Team Magma",
    grunt: TrainerType.MAGMA_GRUNT,
    admins: [TrainerType.TABITHA, TrainerType.COURTNEY],
    boss: TrainerType.MAXIE,
    champion: TrainerType.STEVEN,
    types: [PokemonType.FIRE, PokemonType.GROUND, PokemonType.DARK],
    biome: BiomeId.VOLCANO,
  },
  {
    name: "Team Aqua",
    grunt: TrainerType.AQUA_GRUNT,
    admins: [TrainerType.MATT, TrainerType.SHELLY],
    boss: TrainerType.ARCHIE,
    champion: TrainerType.WALLACE,
    types: [PokemonType.WATER, PokemonType.POISON, PokemonType.DARK],
    biome: BiomeId.SEABED,
  },
  {
    name: "Team Galactic",
    grunt: TrainerType.GALACTIC_GRUNT,
    admins: [TrainerType.JUPITER, TrainerType.MARS, TrainerType.SATURN],
    boss: TrainerType.CYRUS,
    champion: TrainerType.CYNTHIA,
    types: [PokemonType.PSYCHIC, PokemonType.STEEL, PokemonType.DARK],
    biome: BiomeId.LABORATORY,
  },
];

/** Generic trainers with the types they favour. An empty list means "anything". */
export const ROUTE_TRAINERS: readonly { trainerType: TrainerType; types: readonly PokemonType[] }[] = [
  { trainerType: TrainerType.YOUNGSTER, types: [] },
  { trainerType: TrainerType.SCHOOL_KID, types: [] },
  { trainerType: TrainerType.CAMPER, types: [PokemonType.NORMAL, PokemonType.GRASS] },
  { trainerType: TrainerType.BUG_CATCHER, types: [PokemonType.BUG] },
  { trainerType: TrainerType.HIKER, types: [PokemonType.ROCK, PokemonType.GROUND] },
  { trainerType: TrainerType.FISHERMAN, types: [PokemonType.WATER] },
  { trainerType: TrainerType.BIRD_KEEPER, types: [PokemonType.FLYING] },
  { trainerType: TrainerType.AROMA_LADY, types: [PokemonType.GRASS] },
  { trainerType: TrainerType.BLACK_BELT, types: [PokemonType.FIGHTING] },
  { trainerType: TrainerType.HEX_MANIAC, types: [PokemonType.GHOST] },
  { trainerType: TrainerType.PSYCHIC, types: [PokemonType.PSYCHIC] },
  { trainerType: TrainerType.SCIENTIST, types: [PokemonType.ELECTRIC, PokemonType.POISON, PokemonType.STEEL] },
  { trainerType: TrainerType.ROUGHNECK, types: [PokemonType.DARK, PokemonType.POISON] },
  { trainerType: TrainerType.BREEDER, types: [] },
];

export const VETERAN_TRAINERS: readonly TrainerType[] = [TrainerType.ACE_TRAINER, TrainerType.VETERAN];

const GYM_TRAINER_BY_TYPE: Record<number, TrainerType> = {
  [PokemonType.FIGHTING]: TrainerType.BLACK_BELT,
  [PokemonType.FLYING]: TrainerType.BIRD_KEEPER,
  [PokemonType.POISON]: TrainerType.ROUGHNECK,
  [PokemonType.GROUND]: TrainerType.HIKER,
  [PokemonType.ROCK]: TrainerType.HIKER,
  [PokemonType.BUG]: TrainerType.BUG_CATCHER,
  [PokemonType.GHOST]: TrainerType.HEX_MANIAC,
  [PokemonType.STEEL]: TrainerType.WORKER,
  [PokemonType.FIRE]: TrainerType.FIREBREATHER,
  [PokemonType.WATER]: TrainerType.SWIMMER,
  [PokemonType.GRASS]: TrainerType.AROMA_LADY,
  [PokemonType.ELECTRIC]: TrainerType.GUITARIST,
  [PokemonType.PSYCHIC]: TrainerType.PSYCHIC,
  [PokemonType.ICE]: TrainerType.SNOW_WORKER,
  [PokemonType.DRAGON]: TrainerType.DRAGON_TAMER,
  [PokemonType.DARK]: TrainerType.ROUGHNECK,
  [PokemonType.FAIRY]: TrainerType.FAIRY_TALE_GIRL,
};

export function getGymTrainerType(type: PokemonType): TrainerType {
  return GYM_TRAINER_BY_TYPE[type] ?? TrainerType.ACE_TRAINER;
}

const GYM_BIOME_BY_TYPE: Record<number, BiomeId> = {
  [PokemonType.NORMAL]: BiomeId.METROPOLIS,
  [PokemonType.FIGHTING]: BiomeId.DOJO,
  [PokemonType.FLYING]: BiomeId.MOUNTAIN,
  [PokemonType.POISON]: BiomeId.SWAMP,
  [PokemonType.GROUND]: BiomeId.BADLANDS,
  [PokemonType.ROCK]: BiomeId.CAVE,
  [PokemonType.BUG]: BiomeId.FOREST,
  [PokemonType.GHOST]: BiomeId.GRAVEYARD,
  [PokemonType.STEEL]: BiomeId.FACTORY,
  [PokemonType.FIRE]: BiomeId.VOLCANO,
  [PokemonType.WATER]: BiomeId.BEACH,
  [PokemonType.GRASS]: BiomeId.JUNGLE,
  [PokemonType.ELECTRIC]: BiomeId.POWER_PLANT,
  [PokemonType.PSYCHIC]: BiomeId.RUINS,
  [PokemonType.ICE]: BiomeId.ICE_CAVE,
  [PokemonType.DRAGON]: BiomeId.WASTELAND,
  [PokemonType.DARK]: BiomeId.ABYSS,
  [PokemonType.FAIRY]: BiomeId.FAIRY_CAVE,
};

export function getGymBiome(type: PokemonType): BiomeId {
  return GYM_BIOME_BY_TYPE[type] ?? BiomeId.METROPOLIS;
}
