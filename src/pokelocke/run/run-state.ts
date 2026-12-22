/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { PokelockeGymNodePlan, PokelockeRouteNodePlan } from "#pokelocke/run/run-node";
import type { PokemonData } from "#system/pokemon-data";

export interface PokelockeRouteCatchLedgerEntry {
  routeNodeId: string;
  familyId: SpeciesId;
  speciesId: SpeciesId;
  caught: boolean;
}

export interface PokelockeDeathBoxEntry {
  pokemon: PokemonData;
  routeCaught?: string;
  levelDied: number;
  battleNodeId: string;
  cause?: string;
}

export interface PokelockeBagEntry {
  itemId: string;
  quantity: number;
}

export interface PokelockeHeldItemSlot {
  pokemonId: number;
  itemId: string;
}

export interface PokelockeTownState {
  unlockedSystems: string[];
}

export interface PokelockeRunProgress {
  nextBattleIndex: number;
  claimedRouteItemRewardIds: string[];
}

export interface PokelockeGeneratedRunPlan {
  gymTypes: PokemonType[];
  eliteFourTypes: PokemonType[];
  championProfileId: string;
  routeNodes: PokelockeRouteNodePlan[];
  gymNodes: PokelockeGymNodePlan[];
  shopInventories: Record<string, string[]>;
}

export interface PokelockeSessionData {
  runId: string;
  runSeed: string;
  currentNodeId: string;
  currentLevelCap: number;
  badges: number;
  routeCatchLedger: PokelockeRouteCatchLedgerEntry[];
  deathBox: PokelockeDeathBoxEntry[];
  livingBox: PokemonData[];
  bag: PokelockeBagEntry[];
  heldItemSlots: PokelockeHeldItemSlot[];
  generatedPlan: PokelockeGeneratedRunPlan;
  progress: PokelockeRunProgress;
  townState: PokelockeTownState;
}

export interface PokelockeSystemData {
  previousRunCaughtFamilies: SpeciesId[];
  previousRunLegacyStarterOptions: SpeciesId[];
  permanentStarterUnlocks: SpeciesId[];
  townUpgradeUnlocks: string[];
  achievementProgress: Record<string, number>;
}
