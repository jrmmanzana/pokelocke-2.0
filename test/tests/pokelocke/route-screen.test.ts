import type { BiomeId } from "#enums/biome-id";
import { getRouteBiomePool } from "#pokelocke/content/biome-route-pools";
import { MAP_SPOTS, placeTags } from "#pokelocke/ui/route-screen";
import { describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Every set of three places that a route can offer. */
function getAllChoices(): BiomeId[][] {
  const choices = new Map<string, BiomeId[]>();
  for (let badges = 0; badges < 8; badges++) {
    const pool = getRouteBiomePool(badges);
    pool.forEach((a, i) =>
      pool.slice(i + 1).forEach((b, j) =>
        pool.slice(i + j + 2).forEach(c => {
          choices.set([a, b, c].sort((x, y) => x - y).join(), [a, b, c]);
        }),
      ),
    );
  }
  return [...choices.values()];
}

describe("Pokelocke region map", () => {
  it("has a spot for every place a route can lead to", () => {
    for (let badges = 0; badges < 8; badges++) {
      for (const biome of getRouteBiomePool(badges)) {
        expect(MAP_SPOTS[biome], `biome ${biome}`).toBeDefined();
      }
    }
  });

  it("keeps every name readable, whatever the choices are", () => {
    const choices = getAllChoices();
    expect(choices.length).toBeGreaterThan(500);
    for (const biomes of choices) {
      const places = placeTags(biomes);
      expect(places.map(({ biome }) => biome).sort()).toEqual([...biomes].sort());
      const tags = places.map(({ tag }) => ({ ...tag, height: 10 }));
      const pins = places.map(({ x, pinY }) => ({ x: x - 8.5, y: pinY - 22, width: 17, height: 22 }));
      const names = places.map(({ name }) => name).join(", ");
      tags.forEach((tag, index) => {
        expect(tag.x, names).toBeGreaterThanOrEqual(2);
        expect(tag.x + tag.width, names).toBeLessThanOrEqual(318);
        expect(tag.y, names).toBeGreaterThanOrEqual(18);
        expect(tag.y + tag.height, names).toBeLessThanOrEqual(138);
        expect(
          tags.slice(index + 1).some(other => overlaps(tag, other)),
          names,
        ).toBe(false);
        expect(
          pins.some(pin => overlaps(tag, pin)),
          names,
        ).toBe(false);
      });
    }
  });
});
