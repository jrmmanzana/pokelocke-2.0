/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BiomeId } from "#enums/biome-id";
import { PLACES } from "#pokelocke/content/places";
import { getCommonTypes } from "#pokelocke/content/wild-odds";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

/** The part of the screen that the map takes up. */
export const REGION_AREA = { x: 34, y: 18, width: 286, height: 121 };
/** Nobody lives here: this pixel is part of the sea. */
export const OCEAN = -1;

/** One piece of the puzzle. Pieces without a biome are sea. */
export interface RegionPiece {
  /** Its middle, on the screen. */
  x: number;
  y: number;
  biome?: BiomeId;
}

/** An island made up of every place there is. It says which piece goes where, and `drawPieces` works out their outlines. */
export interface Region {
  start: BiomeId;
  pieces: RegionPiece[];
  /** Angles that make the borders wavy: across, down and shift for each wave. */
  waves: [number, number, number][];
  /** Which places touch, by biome. */
  neighbors: Partial<Record<BiomeId, BiomeId[]>>;
}

/** Every pixel of {@linkcode REGION_AREA}, row by row, with the index of the piece that it belongs to. */
export type RegionPixels = Int8Array;

/** Pieces that make room for bays and lagoons. */
const SEA_PIECES = 9;
/** Free space around the island. */
const MARGIN = { x: 4, top: 6, bottom: 6 };
/** A piece is a little wider than it is high, like the pictures on it. */
const HEIGHT_WEIGHT = 1.15;
/** Two places only count as neighbors if you can see that they touch. */
const SHORTEST_BORDER = 6;
const FEWEST_WAYS = 3;
/** In pixels, so that there is room for its picture. */
const SMALLEST_PIECE = 450;
/** From this wildness on, a place is too far from the start to get there before gym 1. */
const FAR_WILDNESS = 4;
const FAR_STEPS = 3;
/** Most islands take a few attempts. This is only here so that a bug could never hang the game. */
const ISLAND_ATTEMPTS = 1000;
const SHUFFLES = 4000;

const { width: WIDTH, height: HEIGHT } = REGION_AREA;

// #region Drawing the pieces

function getWave(waves: Region["waves"], x: number, y: number, shift: number): number {
  let sum = 0;
  for (const [across, down, start] of waves) {
    sum += Math.sin(x * across + y * down + start + shift);
  }
  return sum / waves.length;
}

function getNearest(pieces: readonly RegionPiece[], x: number, y: number): number {
  let nearest = 0;
  let shortest = Number.POSITIVE_INFINITY;
  for (let i = 0; i < pieces.length; i++) {
    const distance = (pieces[i].x - x) ** 2 + ((pieces[i].y - y) * HEIGHT_WEIGHT) ** 2;
    if (distance < shortest) {
      shortest = distance;
      nearest = i;
    }
  }
  return nearest;
}

/** Which piece each pixel belongs to: the nearest one, along borders that waver a bit. */
export function drawPieces({ pieces, waves }: Pick<Region, "pieces" | "waves">): RegionPixels {
  const pixels = new Int8Array(WIDTH * HEIGHT);
  for (let row = 0; row < HEIGHT; row++) {
    for (let column = 0; column < WIDTH; column++) {
      const x = column + REGION_AREA.x;
      const y = row + REGION_AREA.y;
      const edge = Math.min(
        column - MARGIN.x,
        WIDTH - MARGIN.x - column,
        row - MARGIN.top,
        HEIGHT - MARGIN.bottom - row,
      );
      pixels[row * WIDTH + column] =
        edge + getWave(waves, x, y, 4) * 6 > 0
          ? getNearest(pieces, x + getWave(waves, x, y, 0) * 10, y + getWave(waves, x, y, 2) * 8)
          : OCEAN;
    }
  }
  return removeSplinters(pixels, pieces.length);
}

function forEachAdjacent(index: number, visit: (next: number) => void): void {
  const column = index % WIDTH;
  if (column > 0) {
    visit(index - 1);
  }
  if (column < WIDTH - 1) {
    visit(index + 1);
  }
  if (index >= WIDTH) {
    visit(index - WIDTH);
  }
  if (index < WIDTH * (HEIGHT - 1)) {
    visit(index + WIDTH);
  }
}

/** Waves can cut a corner off a piece. It then goes to whoever is around it. */
function removeSplinters(pixels: RegionPixels, count: number): RegionPixels {
  const seen = new Uint8Array(pixels.length);
  const largest: number[][] = Array.from({ length: count }, () => []);
  for (let first = 0; first < pixels.length; first++) {
    const piece = pixels[first];
    if (piece === OCEAN || seen[first]) {
      continue;
    }
    const part = [first];
    seen[first] = 1;
    for (const index of part) {
      forEachAdjacent(index, next => {
        if (!seen[next] && pixels[next] === piece) {
          seen[next] = 1;
          part.push(next);
        }
      });
    }
    if (part.length > largest[piece].length) {
      largest[piece] = part;
    }
  }
  const result = new Int8Array(pixels.length).fill(count);
  const known = largest.flat();
  pixels.forEach((piece, index) => {
    if (piece === OCEAN) {
      known.push(index);
    }
  });
  return fillGaps(result, pixels, known, count);
}

function fillGaps(result: RegionPixels, pixels: RegionPixels, queue: number[], unknown: number): RegionPixels {
  for (const index of queue) {
    result[index] = pixels[index];
  }
  for (const index of queue) {
    forEachAdjacent(index, next => {
      if (result[next] === unknown) {
        result[next] = result[index];
        queue.push(next);
      }
    });
  }
  return result;
}

/** How many pixels each pair of pieces shares as a border. The last row and column stand for the open sea. */
function measureBorders(pixels: RegionPixels, count: number): number[][] {
  const borders = Array.from({ length: count + 1 }, () => new Array<number>(count + 1).fill(0));
  const add = (a: number, b: number) => {
    if (a !== b) {
      const [from, to] = [a, b].map(piece => (piece === OCEAN ? count : piece));
      borders[from][to]++;
      borders[to][from]++;
    }
  };
  for (let index = 0; index < pixels.length; index++) {
    if (index % WIDTH < WIDTH - 1) {
      add(pixels[index], pixels[index + 1]);
    }
    if (index < WIDTH * (HEIGHT - 1)) {
      add(pixels[index], pixels[index + WIDTH]);
    }
  }
  return borders;
}

// #endregion
// #region Making an island

/** Spread points evenly, but not in rows. */
function scatterPieces(picker: SeededPicker, count: number): RegionPiece[] {
  let pieces: RegionPiece[] = Array.from({ length: count }, () => ({
    x: REGION_AREA.x + picker.nextInt(WIDTH),
    y: REGION_AREA.y + picker.nextInt(HEIGHT),
  }));
  for (let round = 0; round < 5; round++) {
    // Each point moves to the middle of what is nearest to it.
    const sums = pieces.map(() => ({ x: 0, y: 0, size: 0 }));
    for (let x = REGION_AREA.x + MARGIN.x; x < REGION_AREA.x + WIDTH - MARGIN.x; x += 4) {
      for (let y = REGION_AREA.y + MARGIN.top; y < REGION_AREA.y + HEIGHT - MARGIN.bottom; y += 4) {
        const sum = sums[getNearest(pieces, x, y)];
        sum.x += x;
        sum.y += y;
        sum.size++;
      }
    }
    pieces = pieces.map((piece, index) => {
      const { x, y, size } = sums[index];
      return size > 0 ? { x: x / size, y: y / size } : piece;
    });
  }
  return pieces;
}

function getSteps(ways: readonly (readonly number[])[], from: number): number[] {
  const steps = ways.map(() => Number.POSITIVE_INFINITY);
  steps[from] = 0;
  const queue = [from];
  for (const piece of queue) {
    for (const next of ways[piece]) {
      if (steps[next] === Number.POSITIVE_INFINITY) {
        steps[next] = steps[piece] + 1;
        queue.push(next);
      }
    }
  }
  return steps;
}

/**
 * Let the sea take bites out of the land.
 * @returns The pieces that are left, or `null` if this cannot be done without cutting somebody off
 */
function carveIsland(picker: SeededPicker, pieces: readonly RegionPiece[], borders: number[][]): number[] | null {
  const bites = Array.from({ length: 2 + picker.nextInt(3) }, () => ({
    x: REGION_AREA.x + picker.nextInt(WIDTH),
    y: REGION_AREA.y + picker.nextInt(HEIGHT),
  }));
  const getDepth = ({ x, y }: RegionPiece) => Math.min(...bites.map(bite => Math.hypot(bite.x - x, bite.y - y)));
  const order = pieces.map((_, index) => index).sort((a, b) => getDepth(pieces[a]) - getDepth(pieces[b]));
  let land = pieces.map((_, index) => index);
  while (land.length > PLACES.length) {
    const ways = getWays(land, borders);
    const remaining = order.filter(piece => land.includes(piece));
    // Corners with too few ways out are the first to go.
    const corners = remaining.filter(piece => ways[land.indexOf(piece)].length < FEWEST_WAYS);
    const next = [...corners, ...remaining].find(piece =>
      isConnected(
        getWays(
          land.filter(other => other !== piece),
          borders,
        ),
      ),
    );
    if (next === undefined) {
      return null;
    }
    land = land.filter(other => other !== next);
  }
  return isWalkable(getWays(land, borders)) ? land : null;
}

function getWays(land: readonly number[], borders: number[][]): number[][] {
  return land.map(piece => land.flatMap((other, index) => (borders[piece][other] >= SHORTEST_BORDER ? [index] : [])));
}

function isConnected(ways: readonly number[][]): boolean {
  return !getSteps(ways, 0).includes(Number.POSITIVE_INFINITY);
}

/** Whether you can get everywhere, with a choice of where to go next in every place. */
function isWalkable(ways: readonly number[][]): boolean {
  return ways.every(({ length }) => length >= FEWEST_WAYS) && isConnected(ways);
}

/** Shuffle the places until every one of them has different kinds of places around it. */
function assignPlaces(picker: SeededPicker, ways: number[][], coast: boolean[]): { order: number[]; start: number } {
  const kinds = PLACES.map(({ biome }) => getCommonTypes(biome)[0]);
  // There has to be enough room for the wild places far away from the start.
  const farPlaces = PLACES.filter(({ wildness }) => wildness >= FAR_WILDNESS).length;
  const starts = ways.flatMap((_, index) =>
    getSteps(ways, index).filter(steps => steps >= FAR_STEPS).length > farPlaces ? [index] : [],
  );
  const start = starts.length > 0 ? picker.pick(starts) : 0;
  const steps = getSteps(ways, start);
  const order = picker.pickUnique(
    PLACES.map((_, index) => index),
    PLACES.length,
  );

  const getProblems = (spot: number): number => {
    const { wildness, isWater } = PLACES[order[spot]];
    const around = ways[spot].map(other => kinds[order[other]]);
    let problems = Math.max(3 - new Set(around).size, 0) * 10;
    for (const kind of new Set(around)) {
      problems += Math.max(around.filter(other => other === kind).length - 2, 0);
    }
    if (isWater && !coast[spot]) {
      problems += 10;
    }
    if ((spot === start && wildness > 0) || (wildness >= FAR_WILDNESS && steps[spot] < FAR_STEPS)) {
      problems += 10;
    }
    return problems;
  };
  const countProblems = () => ways.reduce((sum, _, spot) => sum + getProblems(spot), 0);

  let problems = countProblems();
  for (let i = 0; i < SHUFFLES && problems > 0; i++) {
    const [a, b] = [picker.nextInt(order.length), picker.nextInt(order.length)];
    [order[a], order[b]] = [order[b], order[a]];
    const next = countProblems();
    if (next > problems) {
      [order[a], order[b]] = [order[b], order[a]];
    } else {
      problems = next;
    }
  }
  return { order, start };
}

/** A different island for every seed, with every place somewhere else. */
export function generateRegion(seed: string): Region {
  const picker = new SeededPicker(`${seed}-region`);
  for (let attempt = 0; ; attempt++) {
    const waves = Array.from({ length: 7 }, (): [number, number, number] => [
      (30 + picker.nextInt(130)) / 1000,
      (30 + picker.nextInt(130)) / 1000,
      picker.nextInt(628) / 100,
    ]);
    const pieces = scatterPieces(picker, PLACES.length + SEA_PIECES);
    const pixels = drawPieces({ pieces, waves });
    const borders = measureBorders(pixels, pieces.length);
    const land = carveIsland(picker, pieces, borders);
    if (!land || land.some(piece => pixels.filter(other => other === piece).length < SMALLEST_PIECE)) {
      if (attempt >= ISLAND_ATTEMPTS) {
        throw new Error(`Could not make an island for seed ${seed}.`);
      }
      continue;
    }
    const ways = getWays(land, borders);
    const isSea = [...pieces.map((_, index) => !land.includes(index)), true];
    const coast = land.map(piece => borders[piece].some((length, other) => isSea[other] && length >= SHORTEST_BORDER));
    const { order, start } = assignPlaces(picker, ways, coast);
    const getBiome = (spot: number) => PLACES[order[spot]].biome;
    const neighbors: Region["neighbors"] = {};
    ways.forEach((others, spot) => {
      neighbors[getBiome(spot)] = others.map(getBiome);
      pieces[land[spot]].biome = getBiome(spot);
    });
    return { start: getBiome(start), pieces, waves, neighbors };
  }
}

// #endregion

/** The island of a run. It follows from the seed, so runs from before there were islands get one as well. */
export function getRegion({ generatedPlan, runSeed }: PokelockeSessionData): Region {
  generatedPlan.region ??= generateRegion(runSeed);
  return generatedPlan.region;
}

/** The last place that the player travelled to, or where the run began. */
export function getWhereabouts(session: PokelockeSessionData): BiomeId {
  const visited = session.generatedPlan.nodes.findLast(({ selectedBiome }) => selectedBiome !== undefined);
  return visited?.selectedBiome ?? getRegion(session).start;
}

/** Where a route can lead: to any place that touches the one where the player is. */
export function getRouteChoices(session: PokelockeSessionData): BiomeId[] {
  return getRegion(session).neighbors[getWhereabouts(session)]!;
}

/** How many routes it takes to get from one place to every other. */
export function getDistances({ neighbors }: Region, from: BiomeId): Map<BiomeId, number> {
  const distances = new Map([[from, 0]]);
  for (const [biome, distance] of distances) {
    for (const next of neighbors[biome]!) {
      if (!distances.has(next)) {
        distances.set(next, distance + 1);
      }
    }
  }
  return distances;
}
