/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BiomeId } from "#enums/biome-id";
import { getBiomeName } from "#utils/common";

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

/** Biomes a route can offer once the player holds the given number of badges. */
export function getRouteBiomePool(badges: number): BiomeId[] {
  const unlocked = ROUTE_BIOMES_BY_BADGE.slice(0, badges + 1).flat();
  // Later routes lean on the newer biomes so the run keeps showing new Pokemon.
  return unlocked.slice(-12);
}

/** Short hints shown next to each biome when choosing a route. */
export const BIOME_THEMES: Partial<Record<BiomeId, string>> = {
  [BiomeId.PLAINS]: "Normal, Electric",
  [BiomeId.GRASS]: "Grass, Normal",
  [BiomeId.TALL_GRASS]: "Bug, Poison",
  [BiomeId.FOREST]: "Bug, Grass",
  [BiomeId.LAKE]: "Water, Bug",
  [BiomeId.CAVE]: "Rock, Ground",
  [BiomeId.SWAMP]: "Poison, Water",
  [BiomeId.BEACH]: "Water, Rock",
  [BiomeId.MEADOW]: "Fairy, Grass",
  [BiomeId.BADLANDS]: "Ground, Rock",
  [BiomeId.SEA]: "Water, Flying",
  [BiomeId.MOUNTAIN]: "Flying, Rock",
  [BiomeId.DESERT]: "Ground, Rock",
  [BiomeId.CONSTRUCTION_SITE]: "Fighting, Steel",
  [BiomeId.POWER_PLANT]: "Electric",
  [BiomeId.JUNGLE]: "Grass, Bug",
  [BiomeId.GRAVEYARD]: "Ghost",
  [BiomeId.SNOWY_FOREST]: "Ice, Psychic",
  [BiomeId.VOLCANO]: "Fire",
  [BiomeId.ICE_CAVE]: "Ice",
  [BiomeId.RUINS]: "Psychic, Ghost",
  [BiomeId.FAIRY_CAVE]: "Fairy",
  [BiomeId.SEABED]: "Water",
  [BiomeId.FACTORY]: "Steel, Electric",
  [BiomeId.WASTELAND]: "Dragon",
  [BiomeId.ABYSS]: "Dark",
};

export function getBiomeLabel(biome: BiomeId): string {
  const theme = BIOME_THEMES[biome];
  return theme ? `${getBiomeName(biome)} (${theme})` : getBiomeName(biome);
}
