/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createPlan, type Duel, type Effect, playOut } from "#pokelocke/run/foresight";
import { describe, expect, it } from "vitest";

const DUEL: Duel = {
  hp: 100,
  maxHp: 100,
  foeHp: 100,
  foeMaxHp: 100,
  dealt: 25,
  taken: 20,
  firstChance: 1,
  residual: 0,
  foeResidual: 0,
  caution: 1,
};
const ATTACK = 25;

/** What something is worth compared to attacking. */
function compare(duel: Partial<Duel>, effect: Effect, payoff = 0): number {
  return createPlan({ ...DUEL, ...duel }, ATTACK)({ effect, payoff }, false) - ATTACK;
}

describe("Looking ahead", () => {
  it("heals when it is hurt and can take the next hits, and not otherwise", () => {
    const heal = { heal: 0.5 };
    expect(compare({ hp: 40 }, heal)).toBeGreaterThan(0);
    expect(compare({ hp: 95 }, heal)).toBeLessThan(0);
    // It would lose as much as it heals.
    expect(compare({ hp: 40, taken: 75 }, heal)).toBeLessThan(0);
    // The opponent is about to faint.
    expect(compare({ hp: 40, foeHp: 15 }, heal)).toBeLessThan(0);
  });

  it("takes a knockout while it can", () => {
    for (const effect of [{ heal: 0.5 }, { isFading: true }, { cost: 0.25, shield: 0.25 }, { dealtFactor: 2 }]) {
      expect(compare({ hp: 60, foeHp: 20, dealt: 40, taken: 30 }, effect, 20)).toBeLessThan(0);
    }
  });

  it("poisons whom it cannot beat quickly", () => {
    const poison = { isFading: true };
    expect(compare({ dealt: 10, taken: 10 }, poison)).toBeGreaterThan(0);
    expect(compare({ dealt: 60 }, poison)).toBeLessThan(0);
  });

  it("knows that a turn without an attack costs the more, the closer it is to fainting", () => {
    const healthy = compare({}, {});
    const doomed = compare({ hp: 10 }, {});
    expect(healthy).toBeLessThan(0);
    expect(healthy).toBeGreaterThan(-60);
    expect(compare({ hp: 10, dealt: 90 }, {})).toBeLessThan(compare({ taken: 5, dealt: 90 }, {}));
    expect(doomed).toBeLessThan(0);
    // Something that lasts is still worth it for somebody who is healthy.
    expect(compare({}, {}, 60)).toBeGreaterThan(0);
  });

  it("gains nothing if it faints first", () => {
    const { actChance } = playOut({ ...DUEL, hp: 10, firstChance: 0 }, {});
    expect(actChance).toBe(0);
    const doomed = { hp: 10, foeHp: 20, dealt: 90, firstChance: 0 };
    expect(compare(doomed, {}, 100)).toBeLessThan(0);
    expect(compare(doomed, { heal: 0.5 })).toBeLessThan(0);
    expect(playOut({ ...DUEL, hp: 10, firstChance: 0 }, {}, true).actChance).toBe(1);
  });

  it("puts up a decoy against hits that take more than it costs", () => {
    const decoy = { cost: 0.25, shield: 0.25 };
    expect(compare({ taken: 50 }, decoy)).toBeGreaterThan(compare({ taken: 10 }, decoy));
  });
});
