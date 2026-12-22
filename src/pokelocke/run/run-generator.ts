/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { POKELOCKE_MVP_BIOMES } from "#pokelocke/content/biome-route-pools";
import { POKELOCKE_MVP_GYM_TYPE_POOL, POKELOCKE_MVP_LEVEL_CAPS } from "#pokelocke/content/gym-plan";
import { type PokelockeGymNodePlan, PokelockeNodeKind, PokelockeRouteStepKind } from "#pokelocke/run/run-node";
import type { PokelockeGeneratedRunPlan, PokelockeSessionData } from "#pokelocke/run/run-state";

const MVP_ROUTE_COUNT = 4;
const MVP_GYM_COUNT = 2;
const INITIAL_LEVEL_CAP = 10;

class SeededPicker {
  private state: number;

  constructor(seed: string) {
    this.state = this.hash(seed);
  }

  nextInt(max: number): number {
    if (max <= 1) {
      return 0;
    }
    this.state |= 0;
    this.state = (this.state + 0x6d2b79f5) | 0;
    let value = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) % max;
  }

  pickUnique<T>(items: readonly T[], count: number): T[] {
    const pool = items.slice();
    const picked: T[] = [];
    while (picked.length < count && pool.length > 0) {
      picked.push(pool.splice(this.nextInt(pool.length), 1)[0]);
    }
    return picked;
  }

  private hash(seed: string): number {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
}

export function generatePokelockeMvpRunPlan(seed: string): PokelockeGeneratedRunPlan {
  const picker = new SeededPicker(seed);
  const gymTypes = picker.pickUnique(POKELOCKE_MVP_GYM_TYPE_POOL, MVP_GYM_COUNT);
  const eliteFourTypes = picker.pickUnique(
    POKELOCKE_MVP_GYM_TYPE_POOL.filter(type => !gymTypes.includes(type)),
    Math.min(4, POKELOCKE_MVP_GYM_TYPE_POOL.length - gymTypes.length),
  );

  return {
    gymTypes,
    eliteFourTypes,
    championProfileId: `mvp-champion-${picker.nextInt(4) + 1}`,
    routeNodes: Array.from({ length: MVP_ROUTE_COUNT }, (_, index) => {
      const routeNumber = index + 1;
      const itemRewardId = `mvp-route-${routeNumber}-item-${picker.nextInt(8) + 1}`;
      return {
        id: `route-${routeNumber}`,
        kind: PokelockeNodeKind.ROUTE,
        routeNumber,
        biomeChoices: picker.pickUnique(POKELOCKE_MVP_BIOMES, 3),
        encounterPoolId: `mvp-route-${routeNumber}-encounters`,
        itemRewardId,
        catchConsumed: false,
        steps: [
          {
            id: `route-${routeNumber}-catch`,
            kind: PokelockeRouteStepKind.WILD_ENCOUNTER,
          },
          {
            id: `route-${routeNumber}-reward`,
            kind: PokelockeRouteStepKind.ITEM_REWARD,
            rewardId: itemRewardId,
          },
          {
            id: `route-${routeNumber}-trainer-1`,
            kind: PokelockeRouteStepKind.TRAINER_BATTLE,
            trainer: {
              id: `route-${routeNumber}-trainer-1`,
              threatBand: "moderate",
            },
          },
          {
            id: `route-${routeNumber}-trainer-2`,
            kind: PokelockeRouteStepKind.TRAINER_BATTLE,
            trainer: {
              id: `route-${routeNumber}-trainer-2`,
              threatBand: "high",
            },
          },
        ],
      };
    }),
    gymNodes: gymTypes.map((gymType, index) => {
      const badgeNumber = index + 1;
      return {
        id: `gym-${badgeNumber}`,
        kind: PokelockeNodeKind.GYM,
        badgeNumber,
        gymType,
        levelCap: POKELOCKE_MVP_LEVEL_CAPS[index],
        trainers: [
          {
            id: `gym-${badgeNumber}-trainer-1`,
            threatBand: "veryHigh",
            typeHint: gymType,
          },
          {
            id: `gym-${badgeNumber}-trainer-2`,
            threatBand: "veryHigh",
            typeHint: gymType,
          },
        ],
        leader: {
          id: `gym-${badgeNumber}-leader`,
          threatBand: "boss",
          typeHint: gymType,
        },
      } satisfies PokelockeGymNodePlan;
    }),
    shopInventories: {
      basicMart: ["poke-ball", "potion", "antidote", "paralyze-heal"],
    },
  };
}

export function createInitialPokelockeSessionData(seed: string): PokelockeSessionData {
  const generatedPlan = generatePokelockeMvpRunPlan(seed);
  return {
    runId: seed,
    runSeed: seed,
    currentNodeId: "town-1",
    currentLevelCap: INITIAL_LEVEL_CAP,
    badges: 0,
    routeCatchLedger: [],
    deathBox: [],
    livingBox: [],
    bag: [],
    heldItemSlots: [],
    generatedPlan,
    progress: {
      nextBattleIndex: 0,
      claimedRouteItemRewardIds: [],
    },
    townState: {
      unlockedSystems: ["heal", "pc", "level-to-cap", "basic-mart"],
    },
  };
}
