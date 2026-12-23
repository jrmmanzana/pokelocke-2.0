/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BiomeId } from "#enums/biome-id";

export interface PlaceDefinition {
  biome: BiomeId;
  /** From 0 for where a run can begin to 5 for where the strongest wild Pokemon live. */
  wildness: number;
  /** Color of the ground on the region map. */
  color: number;
  /** Whether it is part of the sea around the island. */
  isWater?: boolean;
}

/** Everywhere that a route can lead to, in the order of the pictures in `places.png` (`place_pictures` in `generate_art.py`). */
export const PLACES: readonly PlaceDefinition[] = [
  { biome: BiomeId.PLAINS, wildness: 0, color: 0xa2d87a },
  { biome: BiomeId.GRASS, wildness: 0, color: 0x84ce6e },
  { biome: BiomeId.TALL_GRASS, wildness: 0, color: 0x62b458 },
  { biome: BiomeId.FOREST, wildness: 0, color: 0x489052 },
  { biome: BiomeId.LAKE, wildness: 0, color: 0x76c070 },
  { biome: BiomeId.CAVE, wildness: 0, color: 0x967860 },
  { biome: BiomeId.SWAMP, wildness: 1, color: 0x788658 },
  { biome: BiomeId.BEACH, wildness: 1, color: 0xf4e2a4 },
  { biome: BiomeId.MEADOW, wildness: 1, color: 0xa0de84 },
  { biome: BiomeId.BADLANDS, wildness: 1, color: 0xcc825c },
  { biome: BiomeId.SEA, wildness: 2, color: 0x4498dc, isWater: true },
  { biome: BiomeId.MOUNTAIN, wildness: 2, color: 0xa89c88 },
  { biome: BiomeId.DESERT, wildness: 2, color: 0xecce88 },
  { biome: BiomeId.CONSTRUCTION_SITE, wildness: 2, color: 0xccb07a },
  { biome: BiomeId.POWER_PLANT, wildness: 3, color: 0xbcbc96 },
  { biome: BiomeId.JUNGLE, wildness: 3, color: 0x327e46 },
  { biome: BiomeId.GRAVEYARD, wildness: 3, color: 0x7e8078 },
  { biome: BiomeId.SNOWY_FOREST, wildness: 3, color: 0xe0eaf4 },
  { biome: BiomeId.VOLCANO, wildness: 4, color: 0x80524a },
  { biome: BiomeId.ICE_CAVE, wildness: 4, color: 0xb0d6f0 },
  { biome: BiomeId.RUINS, wildness: 4, color: 0xccc090 },
  { biome: BiomeId.FAIRY_CAVE, wildness: 4, color: 0xdcb2d4 },
  { biome: BiomeId.SEABED, wildness: 5, color: 0x2c68b4, isWater: true },
  { biome: BiomeId.FACTORY, wildness: 5, color: 0xa4a4a8 },
  { biome: BiomeId.WASTELAND, wildness: 5, color: 0x926264 },
  { biome: BiomeId.ABYSS, wildness: 5, color: 0x564a6a },
];
