/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Gender } from "#data/gender";
import type { BiomeId } from "#enums/biome-id";
import type { MoveId } from "#enums/move-id";
import type { Nature } from "#enums/nature";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { TrainerType } from "#enums/trainer-type";
import type { PlaystyleId } from "#pokelocke/run/playstyles";

export enum PokelockeNodeKind {
  /** The very first battle, against the rival. */
  RIVAL = "rival",
  ROUTE = "route",
  GYM = "gym",
  EVIL_TEAM = "evilTeam",
  /** A single wild battle against a legendary. */
  LEGENDARY = "legendary",
  VICTORY_ROAD = "victoryRoad",
  ELITE_FOUR = "eliteFour",
  CHAMPION = "champion",
}

export enum PokelockeStepKind {
  WILD_ENCOUNTER = "wildEncounter",
  TRAINER_BATTLE = "trainerBattle",
}

/**
 * Who waits at the end of a node:
 * - `trainer` and `duo` offer a battle that can be turned down
 * - `person` is somebody with something to give, sell or trade
 * - `professor` offers a Pokemon
 * - `favor` asks for something now, and makes up for it later
 * - `parent`, `inventor` and `friend` are people who come back to return a favor
 */
export type EncounterKind = "trainer" | "duo" | "person" | "professor" | "favor" | "parent" | "inventor" | "friend";

export type PokelockeThreatBand = "moderate" | "high" | "veryHigh" | "boss";

/** What would otherwise be rolled when the battle starts. */
export interface PreparedSet {
  /** The species that it is at its level. */
  speciesId: SpeciesId;
  formIndex: number;
  gender: Gender;
  abilityIndex: number;
  nature: Nature;
  moves: MoveId[];
}

export interface PokelockeTeamMember {
  /** Unevolved species; it is evolved to suit its level when the battle starts. */
  speciesId: SpeciesId;
  level: number;
  /** Item catalog id. */
  heldItemId?: string;
  /** Terastallizes into this type as soon as it is sent out. */
  teraType?: PokemonType;
  /** Settled in advance, by a friend who plays the bosses. */
  set?: PreparedSet;
}

export interface PokelockeTrainerPlan {
  id: string;
  threatBand: PokelockeThreatBand;
  trainerType: TrainerType;
  female: boolean;
  /** Two trainers who fight side by side, in a double battle. They take turns owning the team members. */
  isPair?: boolean;
  /** Locale keys of their names, for those who introduced themselves before the battle. */
  nameKey?: string;
  partnerNameKey?: string | undefined;
  typeHint?: PokemonType;
  /** How a boss plays. Missing for everybody else, and in older runs. */
  playstyle?: PlaystyleId;
  /** Somebody who has only just started, and knows a single basic attack. */
  isBeginner?: boolean;
  team: PokelockeTeamMember[];
}

export interface PokelockeStepPlan {
  id: string;
  kind: PokelockeStepKind;
  /** Not called `trainer`, because loading a session converts every field with that name. */
  opponent?: PokelockeTrainerPlan;
  wildLevel?: number;
  /** Fully heal the party once this battle is won. */
  healAfter?: boolean;
  /** Somebody who shows up once this battle is won, to heal the party. */
  healer?: TrainerType;
  /** A battle that the player agreed to, for a prize that was named beforehand. */
  isOptional?: boolean;
  /** A single battle in a run for two, and whose it is. */
  duel?: "own" | "partner";
  prize?: { itemId: string; quantity: number };
  /** Somebody who attacks out of nowhere, and has something to say about it. */
  isAmbush?: boolean;
  /** The rival, who has something to say before and after the battle. */
  isRival?: boolean;
}

export interface PokelockeNodePlan {
  id: string;
  kind: PokelockeNodeKind;
  label: string;
  /** Level cap from the town before this node until the node is cleared. */
  levelCap: number;
  /** Whether the player gets a town visit before this node. */
  townBefore: boolean;
  steps: PokelockeStepPlan[];
  /** Who the player runs into once every battle here is won. */
  encounter?: EncounterKind;
  /** Badges the player has by then. Only for routes. */
  badges?: number;
  /** How many routes there are between the last town and this one. Only for routes. */
  position?: number;
  /** Fixed arena. Routes use {@linkcode selectedBiome} instead. */
  biome?: BiomeId;
  selectedBiome?: BiomeId;
  itemRewardId?: string;
  type?: PokemonType;
  badgeNumber?: number;
}

/** Whether the last battle of a node is a double battle. */
export function endsInDoubleBattle({ steps }: PokelockeNodePlan): boolean {
  return !!steps.at(-1)?.opponent?.isPair;
}
