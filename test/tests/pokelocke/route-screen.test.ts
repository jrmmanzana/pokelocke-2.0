import { BiomeId } from "#enums/biome-id";
import { BIOME_STAGES, getOpenBiomes } from "#pokelocke/content/biome-route-pools";
import { MAP_SPOTS } from "#pokelocke/content/region-map";
import { isMixed } from "#pokelocke/content/wild-odds";
import { generateRoadMap, getNeighbors, getRoads, getRouteChoices, getWhereabouts } from "#pokelocke/run/roads";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { placeTags } from "#pokelocke/ui/route-screen";
import { describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

const SEEDS = Array.from({ length: 60 }, (_, index) => `roads-${index}`);
const LAST_STAGE = BIOME_STAGES - 1;

describe("Pokelocke roads", () => {
  it("are the same for the same seed only", () => {
    expect(generateRoadMap("a")).toEqual(generateRoadMap("a"));
    expect(generateRoadMap("a").stages).not.toEqual(generateRoadMap("b").stages);
  });

  it("always leave a real choice, and lead everywhere", () => {
    for (const seed of SEEDS) {
      const map = generateRoadMap(seed);
      for (let badges = 0; badges <= LAST_STAGE; badges++) {
        const places = getOpenBiomes(badges);
        const roads = getRoads(map, badges);
        expect(places).toContain(map.start);
        const reached = new Set([map.start]);
        for (const place of reached) {
          const next = getNeighbors(roads, place);
          next.forEach(biome => reached.add(biome));
          expect(new Set(next).size, seed).toBe(next.length);
          expect(next.length, `${seed}, ${badges} badges, ${place}`).toBeGreaterThanOrEqual(3);
          expect(next.length).toBeLessThanOrEqual(5);
          // Never three water routes, or three of anything else
          expect(isMixed(next)).toBe(true);
        }
        expect([...reached].sort()).toEqual([...places].sort());
      }
      expect(getRoads(map, 8)).toBe(getRoads(map, LAST_STAGE));
    }
  });

  it("start from the last place that was visited", () => {
    const session = createInitialPokelockeSessionData("walk");
    const { nodes, roadMap } = session.generatedPlan;
    const routes = nodes.filter(node => node.kind === PokelockeNodeKind.ROUTE);
    expect(getWhereabouts(session)).toBe(roadMap!.start);
    const [first] = getRouteChoices(session, routes[0]);
    routes[0].selectedBiome = first;
    expect(getWhereabouts(session)).toBe(first);
    expect(getRouteChoices(session, routes[1])).toContain(roadMap!.start);
  });

  it("do not change the choices of a run from before", () => {
    const session = createInitialPokelockeSessionData("old");
    delete session.generatedPlan.roadMap;
    const [node] = session.generatedPlan.nodes;
    node.biomeChoices = [BiomeId.LAKE, BiomeId.CAVE, BiomeId.PLAINS];
    expect(getRouteChoices(session, node)).toEqual(node.biomeChoices);
  });
});

describe("Pokelocke region map", () => {
  it("has a spot for every place a route can lead to", () => {
    for (const biome of getOpenBiomes(LAST_STAGE)) {
      expect(MAP_SPOTS[biome], `biome ${biome}`).toBeDefined();
    }
  });

  it("keeps every name readable, wherever the player is", () => {
    for (const seed of SEEDS) {
      const map = generateRoadMap(seed);
      for (let badges = 0; badges <= LAST_STAGE; badges++) {
        for (const from of getOpenBiomes(badges)) {
          const places = placeTags(getNeighbors(getRoads(map, badges), from), from);
          const tags = places.map(({ tag }) => ({ ...tag, height: 10 }));
          const pins = places.map(({ x, pinY }) => ({ x: x - 8.5, y: pinY - 22, width: 17, height: 22 }));
          const names = `${places.map(({ name }) => name).join(", ")} from ${from}`;
          tags.forEach((tag, index) => {
            const isInside = tag.x >= 31 && tag.x + tag.width <= 318 && tag.y >= 18 && tag.y + tag.height <= 138;
            const isCovered = [...tags.slice(index + 1), ...pins].some(other => overlaps(tag, other));
            expect(isInside && !isCovered, names).toBe(true);
          });
        }
      }
    }
  });
});
