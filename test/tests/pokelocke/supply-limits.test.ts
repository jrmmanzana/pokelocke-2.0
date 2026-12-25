/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getBattleFinds, pickSupplies } from "#pokelocke/content/battle-finds";
import { getPokelockeRouteItemReward, getRouteItemRewardPoolSize } from "#pokelocke/content/route-item-rewards";
import { holdBackHyperPotions, limitSupplies } from "#pokelocke/content/supply-limits";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getMartStock } from "#pokelocke/town/shop-inventory";
import { describe, expect, it } from "vitest";

const SEEDS = Array.from({ length: 300 }, (_, index) => `supplies-${index}`);

/** Share of Hyper Potions in what each source gives, by badges. */
function getShares(badges: number): Record<string, number> {
  const share = (items: string[]) => items.filter(itemId => itemId === "hyper-potion").length / items.length;
  return {
    route: share(
      SEEDS.flatMap(seed =>
        Array.from(
          { length: getRouteItemRewardPoolSize(badges) },
          (_, index) => getPokelockeRouteItemReward(`route-5-item-${index + 1}`, badges, seed)!.itemId,
        ),
      ),
    ),
    offer: share(SEEDS.map(seed => pickSupplies(new SeededPicker(seed), badges).itemId)),
    trainer: share(
      SEEDS.flatMap(seed => {
        const session = createInitialPokelockeSessionData(seed);
        session.badges = badges;
        return getPokelockeBattleSequence(session.generatedPlan).flatMap(battle =>
          getBattleFinds(session, battle).map(({ itemId }) => itemId),
        );
      }),
    ),
    nurse: share(SEEDS.map(seed => holdBackHyperPotions({ itemId: "hyper-potion", quantity: 2 }, badges, seed).itemId)),
    shop: share(getMartStock(badges)),
  };
}

describe("Pokelocke supplies", () => {
  it("has no Hyper Potion anywhere before the third badge", () => {
    for (const badges of [0, 1, 2]) {
      expect(new Set(Object.values(getShares(badges))), `${badges} badges`).toEqual(new Set([0]));
    }
  });

  it("has a few of them with three badges, and the usual number after that", () => {
    const [few, usual] = [getShares(3), getShares(4)];
    expect(few.shop).toBe(0);
    expect(usual.shop).toBeGreaterThan(0);
    for (const source of ["route", "offer", "trainer", "nurse"]) {
      expect(few[source], source).toBeGreaterThan(0);
      expect(few[source], source).toBeLessThan(usual[source] / 2);
    }
  });

  it("sometimes has one less of something, but never nothing, and the same each time", () => {
    const amounts = SEEDS.map(seed => limitSupplies({ itemId: "potion", quantity: 2 }, 0, seed).quantity);
    expect(new Set(amounts)).toEqual(new Set([1, 2]));
    expect(amounts.filter(amount => amount === 1).length / SEEDS.length).toBeLessThan(0.33);
    expect(SEEDS.every(seed => limitSupplies({ itemId: "eviolite", quantity: 1 }, 0, seed).quantity === 1)).toBe(true);
    expect(SEEDS.map(seed => limitSupplies({ itemId: "potion", quantity: 2 }, 0, seed).quantity)).toEqual(amounts);
  });
});
