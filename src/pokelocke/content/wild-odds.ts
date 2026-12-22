/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { allBiomes } from "#data/data-lists";
import type { BiomeId } from "#enums/biome-id";
import { BiomePoolTier } from "#enums/biome-pool-tier";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { TimeOfDay } from "#enums/time-of-day";
import { isLegendary } from "#pokelocke/content/legendaries";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** How often, out of 512, the engine picks from each tier of a biome. */
export const WILD_TIER_ODDS = [
  [BiomePoolTier.COMMON, 356],
  [BiomePoolTier.UNCOMMON, 124],
  [BiomePoolTier.RARE, 26],
  [BiomePoolTier.SUPER_RARE, 5],
  [BiomePoolTier.ULTRA_RARE, 1],
] as const;
/** From this share on, a type is what a place is known for. */
const COMMON_SHARE = 0.25;
const EVOLUTION_SAMPLES = 12;

export interface TypeOdds {
  type: PokemonType;
  /** Chance that the wild Pokemon has this type. They add up to more than 1, since many have two. */
  chance: number;
}

interface WildOddsOptions {
  /** Families that no longer appear, because the player has them. */
  owned?: readonly SpeciesId[];
  /** Turns a species into what it is at the level of the encounter, which can differ from one time to the next. */
  evolve?: (speciesId: SpeciesId) => SpeciesId;
}

/** Work out how likely each type is in a biome, from the same pools that the wild Pokemon come from. */
export function getWildTypeOdds(biome: BiomeId, timeOfDay: TimeOfDay, options: WildOddsOptions = {}): TypeOdds[] {
  const { owned = [], evolve } = options;
  const { pokemonPool } = allBiomes.get(biome);
  const weights = new Map<PokemonType, number>();
  let total = 0;

  for (const [tier, odds] of WILD_TIER_ODDS) {
    let pool: SpeciesId[] = [];
    // An empty tier passes its turn to the one below.
    for (let t: number = tier; t >= BiomePoolTier.COMMON && pool.length === 0; t--) {
      const byTime = pokemonPool[t as BiomePoolTier.COMMON];
      pool = [...byTime[TimeOfDay.ALL], ...(timeOfDay === TimeOfDay.ALL ? [] : byTime[timeOfDay])];
    }
    for (const speciesId of pool) {
      const species = getPokemonSpecies(speciesId);
      // These are rerolled, which leaves the odds of the others in proportion.
      if (isLegendary(species) || owned.includes(species.getRootSpeciesId(true))) {
        continue;
      }
      const samples = evolve && Object.hasOwn(pokemonEvolutions, speciesId) ? EVOLUTION_SAMPLES : 1;
      const weight = odds / pool.length / samples;
      for (let i = 0; i < samples; i++) {
        const { type1, type2 } = evolve ? getPokemonSpecies(evolve(speciesId)) : species;
        total += weight;
        for (const type of new Set([type1, type2])) {
          if (type !== null) {
            weights.set(type, (weights.get(type) ?? 0) + weight);
          }
        }
      }
    }
  }
  return [...weights].map(([type, weight]) => ({ type, chance: weight / total })).sort((a, b) => b.chance - a.chance);
}

const commonTypes = new Map<BiomeId, PokemonType[]>();

/** What a place is known for at any time of day, starting with its main type. */
export function getCommonTypes(biome: BiomeId): PokemonType[] {
  let types = commonTypes.get(biome);
  if (!types) {
    const sums = new Map<PokemonType, number>();
    const times = [TimeOfDay.DAWN, TimeOfDay.DAY, TimeOfDay.DUSK, TimeOfDay.NIGHT] as const;
    for (const { type, chance } of times.flatMap(time => getWildTypeOdds(biome, time))) {
      sums.set(type, (sums.get(type) ?? 0) + chance / times.length);
    }
    const sorted = [...sums].sort(([, a], [, b]) => b - a);
    types = sorted.filter(([, share], index) => index === 0 || share >= COMMON_SHARE).map(([type]) => type);
    commonTypes.set(biome, types);
  }
  return types;
}

/**
 * Whether places are different enough to be a real choice:
 * at least three kinds of place, never the same kind three times, and no type that is common in all of them.
 */
export function isVariedChoice(biomes: readonly BiomeId[]): boolean {
  const types = biomes.map(getCommonTypes);
  return (
    new Set(types.map(([main]) => main)).size >= 3
    && isMixed(biomes)
    && !types[0].some(type => types.every(others => others.includes(type)))
  );
}

/** Whether no kind of place comes up more than twice. */
export function isMixed(biomes: readonly BiomeId[]): boolean {
  const mains = biomes.map(biome => getCommonTypes(biome)[0]);
  return mains.every(type => mains.filter(other => other === type).length <= 2);
}
