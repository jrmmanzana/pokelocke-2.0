/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BiomeId } from "#enums/biome-id";
import { BIOME_STAGES, getOpenBiomes } from "#pokelocke/content/biome-route-pools";
import { MAP_SPOTS, type Point } from "#pokelocke/content/region-map";
import { isMixed, isVariedChoice } from "#pokelocke/content/wild-odds";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

export type Road = [BiomeId, BiomeId];

export interface RoadMap {
  /** Where the run begins. */
  start: BiomeId;
  /** The roads for each number of badges, up to the last badge that opens new places. They work both ways. */
  stages: Road[][];
}

/** More roads than this from one place would crowd the map. */
const MAX_ROADS = 5;
const ATTEMPTS = 150;
/** Fewer ways to go than this is much worse than ways that are too much alike. */
const FEWEST_ROADS = 3;
/** A road picks from this many of the nearest places, so that maps differ but roads stay short. */
const NEAREST = 3;
/** Longer roads are given up when new places open, since those may lie in between. */
const LASTING_LENGTH = 48;

const getSpot = (biome: BiomeId): Point => MAP_SPOTS[biome]!;

function getDistance(a: BiomeId, b: BiomeId): number {
  const [from, to] = [getSpot(a), getSpot(b)];
  return Math.hypot(from.x - to.x, from.y - to.y);
}

/** Whether two roads cross somewhere other than at a shared end. */
function isCrossing([a, b]: Road, [c, d]: Road): boolean {
  if (a === c || a === d || b === c || b === d) {
    return false;
  }
  const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const [p, q, r, s] = [a, b, c, d].map(getSpot);
  return side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q);
}

export function getNeighbors(roads: readonly Road[], biome: BiomeId): BiomeId[] {
  return roads.flatMap(([a, b]) => (a === biome ? [b] : b === biome ? [a] : []));
}

/** The roads that are open with the given number of badges. */
export function getRoads({ stages }: RoadMap, badges: number): Road[] {
  return stages[Math.min(badges, stages.length - 1)];
}

function isConnected(roads: readonly Road[], places: readonly BiomeId[]): boolean {
  const seen = new Set([places[0]]);
  for (const place of seen) {
    getNeighbors(roads, place).forEach(next => seen.add(next));
  }
  return seen.size === places.length;
}

/**
 * Add roads until every place has a real choice of where to go next.
 * @returns How far the result is from that, or 0 if it worked out everywhere
 */
function layRoads(picker: SeededPicker, places: readonly BiomeId[], roads: Road[]): number {
  let problems = 0;
  for (const from of picker.pickUnique(places, places.length)) {
    while (!isVariedChoice(getNeighbors(roads, from))) {
      const known = getNeighbors(roads, from);
      const options = places
        .filter(to => {
          const theirs = getNeighbors(roads, to);
          return (
            to !== from
            && !known.includes(to)
            && known.length < MAX_ROADS
            && theirs.length < MAX_ROADS
            && isMixed([...known, to])
            && isMixed([...theirs, from])
            && !roads.some(road => isCrossing(road, [from, to]))
          );
        })
        .sort((a, b) => getDistance(from, a) - getDistance(from, b));
      if (options.length === 0) {
        problems += known.length < FEWEST_ROADS ? 10 : 1;
        break;
      }
      roads.push([from, picker.pick(options.slice(0, NEAREST))]);
    }
  }
  return problems + (isConnected(roads, places) ? 0 : 10);
}

/** A different road network for every seed. It grows with every badge that opens new places. */
export function generateRoadMap(seed: string): RoadMap {
  const picker = new SeededPicker(`${seed}-roads`);
  const start = picker.pick(getOpenBiomes(0));
  const stages: Road[][] = [];
  for (let badges = 0; badges < BIOME_STAGES; badges++) {
    const places = getOpenBiomes(badges);
    const lasting = (stages.at(-1) ?? []).filter(([a, b]) => getDistance(a, b) <= LASTING_LENGTH);
    let best: Road[] = [];
    let fewest = Number.POSITIVE_INFINITY;
    for (let i = 0; i < ATTEMPTS && fewest > 0; i++) {
      // The longer it takes, the more of the old roads make way.
      const roads = picker.pickUnique(lasting, Math.round(lasting.length * (1 - i / ATTEMPTS)));
      const problems = layRoads(picker, places, roads);
      if (problems < fewest) {
        fewest = problems;
        best = roads;
      }
    }
    stages.push(best);
  }
  return { start, stages };
}

/** The last place that the player travelled to, or where the run began. */
export function getWhereabouts({ generatedPlan: { nodes, roadMap } }: PokelockeSessionData): BiomeId | undefined {
  return nodes.findLast(node => node.selectedBiome !== undefined)?.selectedBiome ?? roadMap?.start;
}

/** Where a route can lead: down any road from where the player is. */
export function getRouteChoices(session: PokelockeSessionData, node: PokelockeNodePlan): BiomeId[] {
  const { roadMap } = session.generatedPlan;
  const from = getWhereabouts(session);
  // Runs from before there were roads have their choices in the plan.
  if (node.biomeChoices || !roadMap || from === undefined) {
    return node.biomeChoices ?? [];
  }
  return getNeighbors(getRoads(roadMap, session.badges), from);
}
