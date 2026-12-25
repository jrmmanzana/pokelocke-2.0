/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Gender } from "#data/gender";
import type { AbilityId } from "#enums/ability-id";
import type { MoveId } from "#enums/move-id";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { CoopWin, RoomMode } from "#pokelocke/pvp/protocol";
import type { Region } from "#pokelocke/run/region";
import type { PokelockeNodePlan, PokelockeTeamMember } from "#pokelocke/run/run-node";
import type { PokemonData } from "#system/pokemon-data";

export interface PokelockeRouteCatchLedgerEntry {
  routeNodeId: string;
  familyId: SpeciesId;
  speciesId: SpeciesId;
  caught: boolean;
  /** Whether this is the encounter of the friend, in a run for two. */
  isPartners?: boolean;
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
  | "trader"
  | "stoneCollector"
  | "richKid"
  | "moveTutor"
  | "veteran"
  | "abilityExpert"
  | "peddler"
  | "nurse";

/** Something that somebody asks for now and makes up for later; see `favors.ts`. */
export type FavorId = "lend" | "egg" | "hurt" | "inventor";

/** The favor that has yet to pay off. */
export interface PokelockeFavor {
  id: FavorId;
  /** Badges the player had at the time. */
  badges: number;
  /** Who was lent out, and what it comes back with. */
  pokemon?: PokemonData;
  moveId?: MoveId;
  /** What is in the egg. */
  speciesId?: SpeciesId;
}

export interface PokelockeRunProgress {
  /** Index of the next battle to start. */
  nextBattleIndex: number;
  /** Number of battles whose rewards and consequences have been applied. */
  settledBattleIndex: number;
  claimedRouteItemRewardIds: string[];
  /** Nodes whose town visit has been completed. */
  visitedTownNodeIds: string[];
  /** The town whose shop was visited last. */
  seenShopNodeId?: string;
  /** What was bought in the current town, and which counters its shop has. Missing in older runs. */
  town?: { id: string; sold: Record<string, number>; counters?: string[] };
  /** The people the player met on the road so far, by the node at whose end they waited. */
  roadEncounters?: { nodeId: string; id: RoadEncounterId }[];
  /** Nodes whose encounter is over, whoever it was. */
  metEncounterNodeIds?: string[];
  /** Whether the breeder has already helped out, which happens once at most. */
  metBreeder?: boolean;
  /** What the professor handed over after the first Pokemon. */
  professorGift?: SpeciesId;
  /** Favors that somebody asked for, whatever the answer was. */
  askedFavors?: FavorId[];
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
  /** The island that the run takes place on. Older runs get theirs once they need it. */
  region?: Region;
  /** TMs on sale, in the order they come into stock. */
  tmStock: PokelockeTmOffer[];
}

/** A mechanic from one of the generations; see `battle-powers.ts`. */
export type BattlePowerId = "mega" | "dynamax" | "tera" | "zmove";

/** A Pokemon of the main player that has been in a battle against the friend. */
export interface SeenPokemon {
  pokemonId: number;
  name: string;
  speciesId: SpeciesId;
  formIndex: number;
  gender: Gender;
  shiny: boolean;
  variant: number;
  level: number;
  types: PokemonType[];
  moves: MoveId[];
  ability: AbilityId | null;
  /** Where it was seen last. */
  place: string;
}

export interface PokelockeBossPlayerData {
  /** Drafts and preparations that are over, whether or not anybody was there for them. */
  doneJobs: string[];
  /** Species that have been on offer, by whose team they were for. What was not picked is gone. */
  offered: Record<string, SpeciesId[]>;
  /** How many drafts each gym team has had. */
  gymPicks: Record<string, number>;
  /** The picks for the Champion, ace first. */
  championPicks: PokelockeTeamMember[];
  seen: SeenPokemon[];
}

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
  favor?: PokelockeFavor | undefined;
  /** Moves that became available since the player last looked at a Pokemon's moves. */
  newMoves?: PokelockeNewMove[];
  /** Powers received so far. Missing in older runs. */
  battlePowers?: BattlePowerId[];
  /** Powers that the item to go with them was handed over for. */
  powerGifts?: BattlePowerId[];
  /** Pokemon that have eaten Max Mushrooms, by id. */
  gigantamaxIds?: number[];
  generatedPlan: PokelockeGeneratedRunPlan;
  /** What a friend who plays the bosses has done and seen. */
  bossPlayer?: PokelockeBossPlayerData;
  progress: PokelockeRunProgress;
  /** Set if two friends do this run together. */
  coop?: PokelockeCoopData;
  /** Set if the run needs a friend. The code stays the same, so that they can always come back with it. */
  room?: { code: string; mode: RoomMode };
}

export interface PokelockeCoopData {
  /** The Pokemon of the friend, whose browser only shows the run. */
  partnerIds: number[];
  /** Whether the friend is done in this town. */
  isPartnerReady?: boolean;
  /** The money of the friend. */
  partnerMoney?: number;
  /** What the friend carries. */
  partnerBag?: PokelockeBagEntry[];
  /** What the two have found and not shared out yet. */
  loot?: PokelockeBagEntry[];
  /** A trade that waits for the other player to agree. */
  offer?: TradeOffer | undefined;
  /** Who of the friend's team evolves with an item, as soon as both leave town. */
  evolutions?: { pokemonId: number; itemId: string }[];
  /** Set once the two have beaten the Champion. */
  win?: CoopWin;
}

export interface TradeOffer {
  by: "own" | "partner";
  /** The Pokemon that whoever makes the offer gives away. */
  gives: number;
  /** The Pokemon that they want for it, or `null` if it is a present. */
  wants: number | null;
}

/** What the professor remembers about a run that is over. */
export interface PokelockeLastRun {
  badges: number;
  isWon: boolean;
  /** The first Pokemon, if it fell. */
  fallenStarter?: SpeciesId;
  /** What the professor handed over later, if it fell. */
  fallenGift?: SpeciesId;
}

export interface PokelockeSystemData {
  previousRunCaughtFamilies: SpeciesId[];
  /** Not in use any more: these were starters for one run only. */
  previousRunLegacyStarterOptions?: SpeciesId[];
  /** Everything ever caught, as starters. Missing in saves from before that was all it took. */
  caughtStarters?: SpeciesId[];
  /** Starters from achievements, and those that hatched from eggs in earlier versions. */
  permanentStarterUnlocks: SpeciesId[];
  /** The first stage of everybody who was on a team that beat the Champion. They can be shiny. */
  winners?: SpeciesId[];
  townUpgradeUnlocks: string[];
  achievementProgress: Record<string, number>;
  /** Starters that won a run, and can begin the next with their hidden ability. */
  hiddenAbilityUnlocks?: SpeciesId[];
  /** The latest runs that were won as somebody's friend, so that none of them counts twice. */
  coopWins?: string[];
  /** The first Pokemon of the last run. */
  lastStarter?: SpeciesId;
  /** How the last run ended, until the next one begins. Missing if the last run was given up. */
  lastRun?: PokelockeLastRun | undefined;
  /** What people said last at each moment, so that they say something else the next time. */
  lastLines?: Record<string, string>;
  /** Whether the professor has explained the rules in full, which happens on the first run only. */
  knowsRules?: boolean;
  /** Whether towns heal the party on arrival. On unless the player turned it off. */
  autoHeal?: boolean;
  /** Whether towns raise the party to the level cap on arrival. Off unless the player turned it on. */
  autoLevel?: boolean;
}
