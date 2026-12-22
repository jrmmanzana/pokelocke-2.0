/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BiomeId } from "#enums/biome-id";

export interface Point {
  x: number;
  y: number;
}

/** Where each biome is on the map. The landmarks are drawn there by `region_map` in `generate_art.py`. */
export const MAP_SPOTS: Partial<Record<BiomeId, Point>> = {
  [BiomeId.SNOWY_FOREST]: { x: 64, y: 48 },
  [BiomeId.ICE_CAVE]: { x: 97, y: 40 },
  [BiomeId.MOUNTAIN]: { x: 130, y: 50 },
  [BiomeId.CAVE]: { x: 161, y: 42 },
  [BiomeId.RUINS]: { x: 194, y: 50 },
  [BiomeId.GRAVEYARD]: { x: 225, y: 42 },
  [BiomeId.ABYSS]: { x: 256, y: 51 },
  [BiomeId.WASTELAND]: { x: 286, y: 43 },
  [BiomeId.FOREST]: { x: 57, y: 78 },
  [BiomeId.LAKE]: { x: 87, y: 71 },
  [BiomeId.GRASS]: { x: 117, y: 81 },
  [BiomeId.PLAINS]: { x: 147, y: 73 },
  [BiomeId.TALL_GRASS]: { x: 177, y: 82 },
  [BiomeId.CONSTRUCTION_SITE]: { x: 207, y: 74 },
  [BiomeId.FACTORY]: { x: 236, y: 83 },
  [BiomeId.POWER_PLANT]: { x: 265, y: 75 },
  [BiomeId.VOLCANO]: { x: 293, y: 78 },
  [BiomeId.JUNGLE]: { x: 59, y: 109 },
  [BiomeId.SWAMP]: { x: 88, y: 102 },
  [BiomeId.MEADOW]: { x: 117, y: 112 },
  [BiomeId.FAIRY_CAVE]: { x: 147, y: 104 },
  [BiomeId.BEACH]: { x: 176, y: 113 },
  [BiomeId.SEA]: { x: 207, y: 122 },
  [BiomeId.BADLANDS]: { x: 238, y: 111 },
  [BiomeId.DESERT]: { x: 266, y: 105 },
  [BiomeId.SEABED]: { x: 296, y: 122 },
};
