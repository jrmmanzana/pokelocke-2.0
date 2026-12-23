import { GRUNT_BADGES, planRoutes, type RouteSpot } from "#pokelocke/run/route-plan";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { describe, expect, it } from "vitest";

const DOUBLE_GYM = 4;
const RUNS = Array.from({ length: 300 }, (_, index) => planRoutes(new SeededPicker(`plan-${index}`), 8, DOUBLE_GYM));

const getStretches = (routes: readonly RouteSpot[]) =>
  Array.from({ length: 8 }, (_, badges) => routes.filter(route => route.badges === badges));
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

describe("Pokelocke route plan", () => {
  it("has two short stretches, two long ones, and none where they would hurt", () => {
    const lengths = new Set<string>();
    for (const routes of RUNS) {
      expect(routes.map(({ number }) => number)).toEqual(Array.from({ length: 16 }, (_, index) => index + 1));
      const stretches = getStretches(routes).map(({ length }) => length);
      expect(stretches.toSorted()).toEqual([1, 1, 2, 2, 2, 2, 3, 3]);
      expect(stretches[0]).toBe(2);
      expect(stretches[1]).toBeLessThan(3);
      expect(stretches[4]).toBeGreaterThan(1);
      lengths.add(stretches.join());
    }
    expect(lengths.size).toBeGreaterThan(20);
  });

  it("has one trainer per route on average, and always a route to breathe on", () => {
    for (const routes of RUNS) {
      expect(sum(routes.map(({ trainers }) => trainers))).toBe(16);
      expect(routes.slice(0, 2).map(({ trainers }) => trainers)).toEqual([1, 1]);
      for (const stretch of getStretches(routes)) {
        expect(stretch.length === 3 && stretch.every(({ trainers }) => trainers === 2)).toBe(false);
      }
    }
  });

  it("has the grunt attack once, on the way to gym 3", () => {
    for (const routes of RUNS) {
      const [grunt, ...others] = routes.filter(({ hasGrunt }) => hasGrunt);
      expect(others).toEqual([]);
      expect(grunt.badges).toBe(GRUNT_BADGES);
      expect(grunt.trainers).toBeGreaterThan(0);
    }
  });

  it("mixes trainers and people, and keeps the promised spots", () => {
    for (const routes of RUNS) {
      const encounters = routes.map(({ encounter }) => encounter);
      const count = (...kinds: string[]) => encounters.filter(kind => kinds.includes(kind)).length;
      expect(encounters[1]).toBe("professor");
      expect(count("professor")).toBe(1);
      expect(count("duo")).toBe(3);
      expect(routes.some(({ encounter, badges }) => encounter === "duo" && badges === DOUBLE_GYM)).toBe(true);
      expect([9, 10]).toContain(count("trainer", "duo"));
      expect([1, 2]).toContain(count("favor"));
      // Two routes after a favor, there is room for whoever comes back.
      encounters.forEach((kind, index) => {
        if (kind === "favor") {
          expect(encounters[index + 2]).toBe("person");
        }
      });
    }
  });
});
