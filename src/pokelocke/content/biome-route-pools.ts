/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BiomeId } from "#enums/biome-id";

/**
 * Biomes offered on routes, grouped by how far into the run they start to appear.
 * Index = minimum number of badges required.
 */
const ROUTE_BIOMES_BY_BADGE: readonly (readonly BiomeId[])[] = [
  [BiomeId.PLAINS, BiomeId.GRASS, BiomeId.TALL_GRASS, BiomeId.FOREST, BiomeId.LAKE, BiomeId.CAVE],
  [BiomeId.SWAMP, BiomeId.BEACH, BiomeId.MEADOW, BiomeId.BADLANDS],
  [BiomeId.SEA, BiomeId.MOUNTAIN, BiomeId.DESERT, BiomeId.CONSTRUCTION_SITE],
  [BiomeId.POWER_PLANT, BiomeId.JUNGLE, BiomeId.GRAVEYARD, BiomeId.SNOWY_FOREST],
  [BiomeId.VOLCANO, BiomeId.ICE_CAVE, BiomeId.RUINS, BiomeId.FAIRY_CAVE],
  [BiomeId.SEABED, BiomeId.FACTORY, BiomeId.WASTELAND, BiomeId.ABYSS],
];

export const BIOME_STAGES = ROUTE_BIOMES_BY_BADGE.length;

/** Biomes that open up once the player holds exactly the given number of badges. */
export function getNewBiomes(badges: number): readonly BiomeId[] {
  return ROUTE_BIOMES_BY_BADGE[badges] ?? [];
}

/** Biomes that routes can lead to once the player holds the given number of badges. */
export function getOpenBiomes(badges: number): BiomeId[] {
  return ROUTE_BIOMES_BY_BADGE.slice(0, badges + 1).flat();
}
