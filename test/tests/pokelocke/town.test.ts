import { StatusEffect } from "#enums/status-effect";
import { getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import type { PokelockeSystemData } from "#pokelocke/run/run-state";
import { buyPokelockeItem, getHeldItemStock, getMartStock } from "#pokelocke/town/shop-inventory";
import { getTmsOnSale } from "#pokelocke/town/tm-stock";
import { hasTownUpgrade, unlockTownUpgradeForNode } from "#pokelocke/town/town-upgrades";
import { describe, expect, it, vi } from "vitest";

function createSystem(): PokelockeSystemData {
  return {
    previousRunCaughtFamilies: [],
    previousRunLegacyStarterOptions: [],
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

  it("changes the TM shelf after each gym", () => {
    const { tmStock } = createInitialPokelockeSessionData("tm").generatedPlan;
    expect(getTmsOnSale(tmStock, 4)).toHaveLength(8);
    expect(getTmsOnSale(tmStock, 5)).not.toEqual(getTmsOnSale(tmStock, 4));
    expect(getTmsOnSale(tmStock, 8)).toHaveLength(8);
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
