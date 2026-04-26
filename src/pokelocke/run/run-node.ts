/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BiomeId } from "#enums/biome-id";
import type { PokemonType } from "#enums/pokemon-type";

export enum PokelockeNodeKind {
  TOWN = "town",
  ROUTE = "route",
  GYM = "gym",
  DEMO_END = "demoEnd",
}

export enum PokelockeRouteStepKind {
  WILD_ENCOUNTER = "wildEncounter",
  ITEM_REWARD = "itemReward",
  TRAINER_BATTLE = "trainerBattle",
}

export interface PokelockeTrainerPlan {
  id: string;
  threatBand: "moderate" | "high" | "veryHigh" | "boss";
  typeHint?: PokemonType;
}

export interface PokelockeRouteStepPlan {
  id: string;
  kind: PokelockeRouteStepKind;
  trainer?: PokelockeTrainerPlan;
  rewardId?: string;
}

export interface PokelockeRouteNodePlan {
  id: string;
  kind: PokelockeNodeKind.ROUTE;
  routeNumber: number;
  biomeChoices: BiomeId[];
  selectedBiome?: BiomeId;
  encounterPoolId: string;
  itemRewardId: string;
  steps: PokelockeRouteStepPlan[];
  catchConsumed: boolean;
}

export interface PokelockeGymNodePlan {
  id: string;
  kind: PokelockeNodeKind.GYM;
  badgeNumber: number;
  gymType: PokemonType;
  levelCap: number;
  trainers: PokelockeTrainerPlan[];
  leader: PokelockeTrainerPlan;
}

export type PokelockeRunNodePlan = PokelockeRouteNodePlan | PokelockeGymNodePlan;
