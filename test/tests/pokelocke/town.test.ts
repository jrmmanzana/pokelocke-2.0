import { SpeciesId } from "#enums/species-id";
import { getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import { getStarterForm, getStarterOptions, recordFinishedRun } from "#pokelocke/rules/legacy-starters";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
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

function recordCatches(session: PokelockeSessionData, ...families: SpeciesId[]): void {
  families.forEach((familyId, index) => {
    session.routeCatchLedger.push({ routeNodeId: `route-${index + 1}`, familyId, speciesId: familyId, caught: true });
  });
}

function createPatient(hp: number, maxHp = 100) {
  return {
    hp,
    getMaxHp: () => maxHp,
    isFainted: () => hp === 0,
    status: null,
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

describe("Pokelocke legacy starters", () => {
  it("regresses evolved catches to their first form", () => {
    expect(getStarterForm(SpeciesId.SALAMENCE)).toBe(SpeciesId.BAGON);
    expect(getStarterForm(SpeciesId.GYARADOS)).toBe(SpeciesId.MAGIKARP);
  });

  it("offers last run's catches for one run only", () => {
    const system = createSystem();
    const first = createInitialPokelockeSessionData("first");
    recordCatches(first, SpeciesId.MAGIKARP);
    recordFinishedRun(system, first);
    expect(getStarterOptions(system)).toContainEqual({ speciesId: SpeciesId.MAGIKARP, source: "legacy" });
    expect(getStarterOptions(system)).toContainEqual({ speciesId: SpeciesId.BULBASAUR, source: "base" });

    recordFinishedRun(system, createInitialPokelockeSessionData("second"));
    expect(getStarterOptions(system).some(option => option.speciesId === SpeciesId.MAGIKARP)).toBe(false);
  });

  it("counts catches by type across runs towards permanent unlocks", () => {
    const system = createSystem();
    const first = createInitialPokelockeSessionData("water-1");
    recordCatches(first, SpeciesId.MAGIKARP, SpeciesId.TENTACOOL);
    expect(recordFinishedRun(system, first)).toEqual([]);

    const second = createInitialPokelockeSessionData("water-2");
    recordCatches(second, SpeciesId.STARYU);
    expect(recordFinishedRun(system, second)).toEqual([SpeciesId.POLIWAG]);
    expect(recordFinishedRun(system, second)).toEqual([]);
  });

  it("unlocks milestone starters only for what was actually cleared", () => {
    const system = createSystem();
    const session = createInitialPokelockeSessionData("milestones");
    session.progress.settledBattleIndex = 27;
    expect(recordFinishedRun(system, session)).toEqual([SpeciesId.RIOLU]);

    session.progress.settledBattleIndex = getPokelockeBattleSequence(session.generatedPlan).length;
    expect(recordFinishedRun(system, session)).toEqual([SpeciesId.LARVITAR, SpeciesId.DRATINI, SpeciesId.BELDUM]);
  });
});
