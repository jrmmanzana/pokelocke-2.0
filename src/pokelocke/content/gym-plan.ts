/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";

/** Every type a gym or Elite Four member can specialise in. */
export const POKELOCKE_GYM_TYPE_POOL: readonly PokemonType[] = [
  PokemonType.NORMAL,
  PokemonType.FIGHTING,
  PokemonType.FLYING,
  PokemonType.POISON,
  PokemonType.GROUND,
  PokemonType.ROCK,
  PokemonType.BUG,
  PokemonType.GHOST,
  PokemonType.STEEL,
  PokemonType.FIRE,
  PokemonType.WATER,
  PokemonType.GRASS,
  PokemonType.ELECTRIC,
  PokemonType.PSYCHIC,
  PokemonType.ICE,
  PokemonType.DRAGON,
  PokemonType.DARK,
  PokemonType.FAIRY,
];

/** Types whose pools are too strong or too thin to be a fair opening gym. */
export const LATE_GYM_TYPES: readonly PokemonType[] = [PokemonType.DRAGON, PokemonType.STEEL, PokemonType.GHOST];

/** Level cap in force on the way to, and inside, each gym. */
export const POKELOCKE_GYM_LEVEL_CAPS = [14, 21, 27, 33, 42, 48, 54, 60] as const;
export const EVIL_TEAM_LEVEL_CAP = 37;
export const VICTORY_ROAD_LEVEL_CAP = 64;
export const ELITE_FOUR_LEVEL_CAP = 70;

/** The evil team attacks once this many badges have been earned. */
export const EVIL_TEAM_AFTER_BADGE = 4;

/** One of these gyms has a pair of leaders: late enough to have a team for it, and before the hardest gyms. */
export const DOUBLE_GYM_BADGES = [4, 5, 6] as const;

/** Team sizes for each gym's leader. */
export const GYM_LEADER_TEAM_SIZES = [2, 3, 4, 4, 5, 5, 6, 6] as const;

/** The most levels that anybody on each leader's team is below the ace. Gym 2 was too easy with 2. */
export const GYM_LEADER_LEVEL_GAPS = [2, 1, 2, 2, 2, 2, 2, 2] as const;

/** How many members of each leader's team hold an item. */
export const GYM_LEADER_HELD_ITEMS = [1, 1, 2, 2, 3, 3, 4, 4] as const;
