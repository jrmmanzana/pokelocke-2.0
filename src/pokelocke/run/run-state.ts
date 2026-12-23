/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MoveId } from "#enums/move-id";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { RoadMap } from "#pokelocke/run/roads";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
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

export interface PokelockeNewMove {
  pokemonId: number;
  moveId: MoveId;
}

/** Somebody to meet on the road; see `encounter-plan.ts`. */
export type RoadEncounterId =
  | "professor"
  | "stoneCollector"
  | "richKid"
  | "moveTutor"
  | "veteran"
  | "abilityExpert"
  | "peddler"
  | "nurse";

export interface PokelockeRunProgress {
  /** Index of the next battle to start. */
  nextBattleIndex: number;
  /** Number of battles whose rewards and consequences have been applied. */
  settledBattleIndex: number;
  claimedRouteItemRewardIds: string[];
  /** Nodes whose town visit has been completed. */
  visitedTownNodeIds: string[];
  /** The town whose shop was visited last, by the node it comes before. */
  seenShopNodeId?: string;
  /** Routes whose catch has been counted towards achievements and eggs. */
  countedCatchRouteIds?: string[];
  /** Who the player met on the road so far, by the node they were on the way to. Missing in older runs. */
  roadEncounters?: { nodeId: string; id: RoadEncounterId }[];
  /** Routes whose pair of trainers has had its answer; see `duo-plan.ts`. */
  metDuoNodeIds?: string[];
  /** Whether the run was last saved between battles rather than in one. */
  inPrep: boolean;
}

export interface PokelockeTmOffer {
  moveId: MoveId;
  price: number;
}

export interface PokelockeGeneratedRunPlan {
  version: number;
  gymTypes: PokemonType[];
  eliteFourTypes: PokemonType[];
  evilTeamName: string;
  nodes: PokelockeNodePlan[];
  /** How the places on the region map are connected. Missing in older runs. */
  roadMap?: RoadMap;
  /** TMs on sale, in the order they come into stock. */
  tmStock: PokelockeTmOffer[];
}

/** A mechanic from one of the generations; see `battle-powers.ts`. */
export type BattlePowerId = "mega" | "dynamax" | "tera" | "zmove";

export interface PokelockeSessionData {
  runId: string;
  runSeed: string;
  currentNodeId: string;
  currentLevelCap: number;
  badges: number;
  /** Evolution families owned this run, including the starter's. */
  caughtFamilies: SpeciesId[];
  routeCatchLedger: PokelockeRouteCatchLedgerEntry[];
  deathBox: PokelockeDeathBoxEntry[];
  livingBox: PokemonData[];
  bag: PokelockeBagEntry[];
  heldItemSlots: PokelockeHeldItemSlot[];
  /** Moves that became available since the player last looked at a Pokemon's moves. */
  newMoves?: PokelockeNewMove[];
  /** Powers received so far. Missing in older runs. */
  battlePowers?: BattlePowerId[];
  /** Powers that the item to go with them was handed over for. */
  powerGifts?: BattlePowerId[];
  /** Pokemon that have eaten Max Mushrooms, by id. */
  gigantamaxIds?: number[];
  generatedPlan: PokelockeGeneratedRunPlan;
  progress: PokelockeRunProgress;
}

export interface PokelockeSystemData {
  previousRunCaughtFamilies: SpeciesId[];
  previousRunLegacyStarterOptions: SpeciesId[];
  permanentStarterUnlocks: SpeciesId[];
  townUpgradeUnlocks: string[];
  achievementProgress: Record<string, number>;
  /** Starters that won a run, and can begin the next with their hidden ability. */
  hiddenAbilityUnlocks?: SpeciesId[];
  /** Whether towns heal the party on arrival. On unless the player turned it off. */
  autoHeal?: boolean;
  /** Whether towns raise the party to the level cap on arrival. Off unless the player turned it on. */
  autoLevel?: boolean;
}
