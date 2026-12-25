import { MoveId } from "#enums/move-id";
import { StatusEffect } from "#enums/status-effect";
import { addPokelockeBagItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import { HAZARD_BADGES } from "#pokelocke/run/playstyles";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import {
  buyPokelockeItem,
  getHeldItemStock,
  getMartStock,
  getSellPrice,
  sellPokelockeItem,
} from "#pokelocke/town/shop-inventory";
import { getTmsOnSale } from "#pokelocke/town/tm-stock";
import { getTownShop } from "#pokelocke/town/town-shop";
import { countStock, isSoldOut, takeOffShelf } from "#pokelocke/town/town-stock";
import { hasTownUpgrade, TOWN_UPGRADES, unlockTownUpgradeForNode } from "#pokelocke/town/town-upgrades";
import { getTownId, getTownName, getTowns, TOWN_NAMES } from "#pokelocke/town/towns";
import { describe, expect, it, vi } from "vitest";

function createSystem(): PokelockeSystemData {
  return {
    previousRunCaughtFamilies: [],
    permanentStarterUnlocks: [],
    townUpgradeUnlocks: [],
    achievementProgress: {},
  };
}

function createPatient(hp: number, maxHp = 100, status: StatusEffect | null = null) {
  return {
    hp,
    getMaxHp: () => maxHp,
    isFainted: () => hp === 0,
    status: status === null ? null : { effect: status },
    resetStatus: vi.fn(),
    moveset: [{ ppUsed: 3 }],
  } as unknown as Parameters<typeof applyMedicine>[2];
}

describe("Pokelocke shops", () => {
  it("only stocks items that exist, and adds more as badges are earned", () => {
    for (const itemId of [...getMartStock(8), ...getHeldItemStock(true)]) {
      expect(getPokelockeItemDefinition(itemId), itemId).not.toBeNull();
    }
    expect(getMartStock(0)).toContain("poke-ball");
    expect(getMartStock(8).length).toBeGreaterThan(getMartStock(0).length);
    expect(getHeldItemStock(false)).not.toContain("leftovers");
  });

  it("charges for purchases and refuses what the player cannot afford", () => {
    const session = createInitialPokelockeSessionData("shop");
    const before = getPokelockeBagQuantity(session, "potion");

    expect(buyPokelockeItem(session, 150, ["potion"], "potion")).toMatchObject({ success: true, newMoney: 50 });
    expect(getPokelockeBagQuantity(session, "potion")).toBe(before + 1);
    expect(buyPokelockeItem(session, 50, ["potion"], "potion")).toMatchObject({ reason: "insufficient-funds" });
    expect(buyPokelockeItem(session, 9999, ["potion"], "leftovers")).toMatchObject({ reason: "unknown-item" });
  });

  it("buys items back for half the price, and never more than there are", () => {
    const session = createInitialPokelockeSessionData("sell");
    const { price } = getPokelockeItemDefinition("choice-band")!;
    expect(sellPokelockeItem(session, "choice-band", 1)).toBe(0);
    addPokelockeBagItem(session, "choice-band", 2);
    expect(sellPokelockeItem(session, "choice-band", 3)).toBe(0);
    expect(sellPokelockeItem(session, "choice-band", 2)).toBe(price);
    expect(getPokelockeBagQuantity(session, "choice-band")).toBe(0);

    for (const itemId of [...getMartStock(8), ...getHeldItemStock(true)]) {
      expect(getSellPrice(itemId), itemId).toBeGreaterThan(0);
      expect(getSellPrice(itemId), itemId).toBeLessThan(getPokelockeItemDefinition(itemId)!.price);
    }
  });

  it("does not take the Master Ball", () => {
    const session = createInitialPokelockeSessionData("master");
    addPokelockeBagItem(session, "master-ball", 1);
    expect(sellPokelockeItem(session, "master-ball", 1)).toBe(0);
    expect(getPokelockeBagQuantity(session, "master-ball")).toBe(1);
  });

  it("changes the TM shelf after each gym", () => {
    const { tmStock } = createInitialPokelockeSessionData("tm").generatedPlan;
    expect(getTmsOnSale(tmStock, 4)).toHaveLength(8);
    expect(getTmsOnSale(tmStock, 5)).not.toEqual(getTmsOnSale(tmStock, 4));
    expect(getTmsOnSale(tmStock, 8)).toHaveLength(8);
  });
});

describe("Pokelocke malls and specials", () => {
  const SEEDS = Array.from({ length: 200 }, (_, index) => `mall-${index}`);

  /** The shop of every town of a run, visited in order. */
  function visitShops(seed: string, system = createSystem(), usefulItems: string[] = []) {
    const session = createInitialPokelockeSessionData(seed);
    const towns = getTowns(session);
    return getPokelockeBattleSequence(session.generatedPlan)
      .filter(({ node, step }) => towns.includes(node) && step === node.steps[0])
      .map(({ waveIndex }) => {
        session.progress.nextBattleIndex = waveIndex - 1;
        session.badges = getPokelockeBattleSequence(session.generatedPlan)
          .slice(0, waveIndex - 1)
          .filter(({ node, endsNode }) => endsNode && node.badgeNumber).length;
        return { badges: session.badges, shop: getTownShop(session, system, usefulItems) };
      });
  }

  /** Defog comes on top of the other TMs. */
  const withDefog = (tms: number, badges: number) => tms + (badges >= HAZARD_BADGES ? 1 : 0);

  it("always sells Defog once bosses set hazards", () => {
    for (const seed of SEEDS.slice(0, 20)) {
      for (const { badges, shop } of visitShops(seed, { ...createSystem(), townUpgradeUnlocks: ["tm-shop"] })) {
        const offers = shop.tms.filter(({ moveId }) => moveId === MoveId.DEFOG);
        expect(offers, `${seed} ${badges}`).toHaveLength(withDefog(0, badges));
      }
    }
  });

  it("guarantees a mall before gym 4 and has a second one in about half of the runs", () => {
    const malls = SEEDS.map(seed => visitShops(seed).filter(({ shop }) => shop.isMall));
    for (const [first, second, ...others] of malls) {
      expect([2, 3]).toContain(first.badges);
      expect(second?.badges ?? 5).toBeGreaterThanOrEqual(5);
      expect(others).toEqual([]);
      expect(first.shop).toMatchObject({ hasReminder: true });
      expect(getHeldItemStock(true)).toEqual(expect.arrayContaining(first.shop.heldItems));
      expect(first.shop.heldItems.length).toBeGreaterThan(25);
      expect(first.shop.tms).toHaveLength(16);
      expect(second?.shop.tms.length ?? 17).toBe(17);
    }
    const share = malls.filter(({ length }) => length === 2).length / SEEDS.length;
    expect(share).toBeGreaterThan(0.38);
    expect(share).toBeLessThan(0.62);
  });

  it("sometimes stocks something special in an ordinary Pokemart, except in the first town", () => {
    const marts = SEEDS.flatMap(seed => visitShops(seed)).filter(({ shop }) => !shop.isMall);
    expect(marts.filter(({ badges, shop }) => badges === 0 && shop.special)).toEqual([]);
    const later = marts.filter(({ badges }) => badges > 0);
    const specials = later.filter(({ shop }) => shop.special);
    expect(specials.length / later.length).toBeGreaterThan(0.6);
    expect(specials.length / later.length).toBeLessThan(0.7);
    for (const { badges, shop } of later) {
      const { special, heldItems, tms } = shop;
      expect(heldItems).toHaveLength(special === "heldItems" ? 6 : 0);
      expect(tms).toHaveLength(special === "tms" ? withDefog(4, badges) : 0);
    }
    expect(new Set(specials.map(({ shop }) => shop.special)).size).toBe(2);
  });

  it("does not call something special that is always on sale", () => {
    const system = createSystem();
    system.townUpgradeUnlocks.push(...Object.keys(TOWN_UPGRADES));
    const marts = SEEDS.flatMap(seed => visitShops(seed, system)).filter(({ shop }) => !shop.isMall);
    expect(marts.every(({ badges, shop }) => shop.special === null && shop.tms.length === withDefog(8, badges))).toBe(
      true,
    );
  });

  it("only sometimes has the evolution items that the player can use, except for malls", () => {
    const useful = ["water-stone", "linking-cord"];
    const shops = SEEDS.flatMap(seed => visitShops(seed, createSystem(), useful));
    const getShare = (list: typeof shops) =>
      list.filter(({ shop }) => shop.evolutionItems.includes("water-stone")).length / list.length;
    expect(getShare(shops.filter(({ shop }) => shop.isMall))).toBe(1);
    expect(getShare(shops.filter(({ shop }) => !shop.isMall))).toBeCloseTo(0.5, 1);
    expect(shops.every(({ shop }) => shop.evolutionItems.every(itemId => useful.includes(itemId)))).toBe(true);
    // Whatever else the player can use does not change what is there.
    const alone = SEEDS.flatMap(seed => visitShops(seed, createSystem(), ["water-stone"]));
    expect(alone.map(({ shop }) => shop.evolutionItems.length > 0)).toEqual(
      shops.map(({ shop }) => shop.evolutionItems.includes("water-stone")),
    );
    expect(visitShops("nobody").every(({ shop }) => shop.evolutionItems.length === 0)).toBe(true);
  });

  it("keeps its stock when the player comes back", () => {
    expect(visitShops("again")).toEqual(visitShops("again"));
  });
});

describe("Pokelocke towns", () => {
  /** Where the player is before the first battle of a node, with the badges earned by then. */
  function arrive(session: PokelockeSessionData, nodeId: string): void {
    const battles = getPokelockeBattleSequence(session.generatedPlan);
    const index = battles.findIndex(({ node }) => node.id === nodeId);
    session.progress.nextBattleIndex = index;
    session.badges = battles.slice(0, index).filter(({ node, endsNode }) => endsNode && node.badgeNumber).length;
  }

  /** The node after a gym. */
  function getNodeAfter(session: PokelockeSessionData, nodeId: string): string {
    const { nodes } = session.generatedPlan;
    return nodes[nodes.findIndex(({ id }) => id === nodeId) + 1].id;
  }

  it("is the same town before and after a gym, with the same shop", () => {
    for (let index = 0; index < 40; index++) {
      const session = createInitialPokelockeSessionData(`gym-town-${index}`);
      const system = createSystem();
      for (const badge of [1, 2, 3, 4, 5, 6, 7, 8]) {
        arrive(session, `gym-${badge}`);
        const [name, shop] = [getTownName(session), getTownShop(session, system, ["water-stone"])];
        takeOffShelf(session, "potion", 5);
        // This opens new counters, but not before the next town.
        unlockTownUpgradeForNode(system, `gym-${badge}`);
        arrive(session, getNodeAfter(session, `gym-${badge}`));
        const { hasReminder, ...after } = getTownShop(session, system, ["water-stone"]);
        expect(hasReminder).toBe(true);
        expect(shop).toMatchObject(after);
        expect(getTownName(session)).toBe(name);
        expect(isSoldOut(session, "potion")).toBe(true);
      }
    }
  });

  it("has a name of its own for each of the ten towns", () => {
    const session = createInitialPokelockeSessionData("names");
    const names = getTowns(session).map(({ id }) => {
      arrive(session, id);
      expect(getTownId(session)).toBe(id);
      return getTownName(session);
    });
    expect(names).toHaveLength(10);
    expect(new Set(names).size).toBe(10);
    expect(new Set(TOWN_NAMES).size).toBe(TOWN_NAMES.length);
  });

  it("runs out of things, and has them again in the next town", () => {
    const session = createInitialPokelockeSessionData("stock");
    arrive(session, "gym-1");
    expect(["potion", "poke-ball", "leftovers", `tm-${MoveId.DEFOG}`].map(key => countStock(session, key))).toEqual([
      5, 10, 1, 1,
    ]);
    takeOffShelf(session, "potion", 3);
    expect(countStock(session, "potion")).toBe(2);
    takeOffShelf(session, "potion", 2);
    expect(isSoldOut(session, "potion")).toBe(true);
    arrive(session, "gym-2");
    expect(countStock(session, "potion")).toBe(5);
  });

  it("knows what to do with a run from before there was a limit", () => {
    const session = createInitialPokelockeSessionData("old");
    arrive(session, "gym-3");
    delete session.progress.town;
    const loaded = JSON.parse(JSON.stringify(session)) as PokelockeSessionData;
    expect(getTownShop(loaded, createSystem()).isMall).toBeTypeOf("boolean");
    expect(countStock(loaded, "potion")).toBe(5);
  });
});

describe("Pokelocke medicine", () => {
  it("heals up to the maximum and uses up the item", () => {
    const session = createInitialPokelockeSessionData("medicine");
    const patient = createPatient(90);
    expect(applyMedicine(session, "potion", patient)).toBe(true);
    expect(patient.hp).toBe(100);
    expect(getPokelockeBagQuantity(session, "potion")).toBe(1);
  });

  it("cures only the conditions it is made for", () => {
    const session = createInitialPokelockeSessionData("cures");
    const burned = createPatient(100, 100, StatusEffect.BURN);
    expect(canUseMedicine("antidote", burned)).toBe(false);
    expect(canUseMedicine("burn-heal", burned)).toBe(true);
    expect(canUseMedicine("full-heal", burned)).toBe(true);

    const poisoned = createPatient(100, 100, StatusEffect.TOXIC);
    expect(applyMedicine(session, "antidote", poisoned)).toBe(true);
    expect(poisoned.resetStatus).toHaveBeenCalled();
  });

  it("is on sale for every condition from the first town", () => {
    for (const itemId of ["antidote", "paralyze-heal", "awakening", "burn-heal", "ice-heal"]) {
      expect(getMartStock(0)).toContain(itemId);
    }
  });

  it("cannot be wasted or used to revive the fallen", () => {
    expect(canUseMedicine("potion", createPatient(100))).toBe(false);
    expect(canUseMedicine("max-potion", createPatient(0))).toBe(false);
    expect(canUseMedicine("elixir", createPatient(100))).toBe(true);
  });
});

describe("Pokelocke town upgrades", () => {
  it("unlocks the move relearner after gym 1, once", () => {
    const system = createSystem();
    expect(hasTownUpgrade(system, "move-relearner")).toBe(false);
    expect(unlockTownUpgradeForNode(system, "route-1")).toBeNull();
    expect(unlockTownUpgradeForNode(system, "gym-1")).toBe("move-relearner");
    expect(unlockTownUpgradeForNode(system, "gym-1")).toBeNull();
    expect(hasTownUpgrade(system, "move-relearner")).toBe(true);
  });
});
