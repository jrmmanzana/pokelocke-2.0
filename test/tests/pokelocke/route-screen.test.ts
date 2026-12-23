import type { BiomeId } from "#enums/biome-id";
import { PLACES } from "#pokelocke/content/places";
import { getCommonTypes } from "#pokelocke/content/wild-odds";
import {
  drawPieces,
  generateRegion,
  getDistances,
  getRegion,
  getRouteChoices,
  getWhereabouts,
  type Region,
} from "#pokelocke/run/region";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { RegionMap } from "#pokelocke/ui/region-map";
import { findHotspot } from "#ui/utils/hotspots";
import { beforeAll, describe, expect, it } from "vitest";

/** The biomes are only known once the tests start. */
let REGIONS: Region[] = [];
beforeAll(() => {
  REGIONS = Array.from({ length: 40 }, (_, index) => generateRegion(`island-${index}`));
});
const ALL_PLACES = PLACES.map(({ biome }) => biome).sort((a, b) => a - b);

describe("Pokelocke region", () => {
  it("is the same for the same seed only", () => {
    expect(generateRegion("a")).toEqual(generateRegion("a"));
    expect(generateRegion("a").neighbors).not.toEqual(generateRegion("b").neighbors);
  });

  it("has every place once, and leads everywhere", () => {
    for (const region of REGIONS) {
      const places = region.pieces.flatMap(({ biome }) => biome ?? []);
      expect(places.sort((a, b) => a - b)).toEqual(ALL_PLACES);
      expect([...getDistances(region, region.start).keys()].sort((a, b) => a - b)).toEqual(ALL_PLACES);
    }
  });

  it("always leaves a real choice, and roads that work both ways", () => {
    for (const { neighbors } of REGIONS) {
      for (const biome of ALL_PLACES) {
        const next = neighbors[biome]!;
        expect(next.length).toBeGreaterThanOrEqual(3);
        expect(new Set(next.map(other => getCommonTypes(other)[0])).size).toBeGreaterThanOrEqual(3);
        expect(next).not.toContain(biome);
        expect(next.every(other => neighbors[other]!.includes(biome))).toBe(true);
      }
    }
  });

  it("starts somewhere tame, with the wildest places out of reach before gym 1", () => {
    for (const region of REGIONS) {
      const distances = getDistances(region, region.start);
      for (const { biome, wildness } of PLACES) {
        expect(biome !== region.start || wildness === 0).toBe(true);
        expect(wildness < 4 || distances.get(biome)! >= 3).toBe(true);
      }
    }
  });

  it("puts different places next to each other every time", () => {
    const [first] = ALL_PLACES;
    const seen = new Set(REGIONS.flatMap(({ neighbors }) => neighbors[first]!));
    expect(seen.size).toBeGreaterThan(20);
  });

  it("can be walked from the last place that was visited, and is made for older runs too", () => {
    const session = createInitialPokelockeSessionData("walk");
    expect(session.generatedPlan.region).toBeUndefined();
    const { start } = getRegion(session);
    const [first] = session.generatedPlan.nodes.filter(node => node.kind === PokelockeNodeKind.ROUTE);
    expect(getWhereabouts(session)).toBe(start);
    first.selectedBiome = getRouteChoices(session)[0];
    expect(getWhereabouts(session)).toBe(first.selectedBiome);
    expect(getRouteChoices(session)).toContain(start);
    // The same goes after a reload.
    const loaded = JSON.parse(JSON.stringify(session));
    expect(getRouteChoices(loaded)).toEqual(getRouteChoices(session));
    expect(drawPieces(getRegion(loaded))).toEqual(drawPieces(getRegion(session)));
  });
});

describe("Pokelocke region map", () => {
  it("fits on the screen, with every picture on its own piece", () => {
    for (const region of REGIONS) {
      const map = new RegionMap(region);
      expect(map.spots).toHaveLength(PLACES.length);
      for (const { biome, x, y } of map.spots) {
        expect(map.getPlaceAt(x, y - 7)).toBe(biome);
        expect(x).toBeGreaterThan(36);
        expect(x).toBeLessThan(316);
        expect(y).toBeGreaterThan(24);
        expect(y).toBeLessThan(138);
      }
    }
  });

  it("finds the piece under the mouse, whatever its shape", () => {
    const map = new RegionMap(REGIONS[0]);
    const hotspots = map.spots.map(({ biome }) => ({
      ...map.area,
      biome,
      contains: (x: number, y: number) => map.getPlaceAt(x, y) === biome,
    }));
    const found = new Set<BiomeId | undefined>();
    for (let x = 0; x < 320; x += 3) {
      for (let y = 0; y < 180; y += 3) {
        const hit = findHotspot(hotspots, x, y)?.biome;
        expect(hit).toBe(map.getPlaceAt(x, y));
        found.add(hit);
      }
    }
    expect(found.size).toBe(PLACES.length + 1);
  });
});
