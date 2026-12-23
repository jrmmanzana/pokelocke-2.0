/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BiomeId } from "#enums/biome-id";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { TrainerType } from "#enums/trainer-type";

export enum PokelockeNodeKind {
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

export type PokelockeThreatBand = "moderate" | "high" | "veryHigh" | "boss";

export interface PokelockeTeamMember {
  /** Unevolved species; it is evolved to suit its level when the battle starts. */
  speciesId: SpeciesId;
  level: number;
  /** Item catalog id. */
  heldItemId?: string;
  /** Terastallizes into this type as soon as it is sent out. */
  teraType?: PokemonType;
}

export interface PokelockeTrainerPlan {
  id: string;
  threatBand: PokelockeThreatBand;
  trainerType: TrainerType;
  female: boolean;
  /** Two trainers who fight side by side, in a double battle. They take turns owning the team members. */
  isPair?: boolean;
  typeHint?: PokemonType;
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
  /** A battle that the player agreed to, for a better prize. */
  isOptional?: boolean;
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
  /** Fixed arena. Routes use {@linkcode selectedBiome} instead. */
  biome?: BiomeId;
  /** Only in runs from before there were roads between the places. */
  biomeChoices?: BiomeId[];
  selectedBiome?: BiomeId;
  itemRewardId?: string;
  type?: PokemonType;
  badgeNumber?: number;
}

/** Whether the last battle of a node is a double battle. */
export function endsInDoubleBattle({ steps }: PokelockeNodePlan): boolean {
  return !!steps.at(-1)?.opponent?.isPair;
}
