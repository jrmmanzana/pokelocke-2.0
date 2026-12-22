import {
  addPokelockeBagItem,
  equipPokelockeHeldItem,
  getPokelockeBagQuantity,
  getPokelockeHeldItemSlot,
  removePokelockeBagItem,
  unequipPokelockeHeldItem,
} from "#pokelocke/items/bag";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { describe, expect, it } from "vitest";

describe("Pokelocke bag", () => {
  it("tracks item quantities in run state", () => {
    const session = createInitialPokelockeSessionData("bag-seed");
    session.bag = [];

    expect(addPokelockeBagItem(session, "poke-ball", 5)).toEqual({
      success: true,
      itemId: "poke-ball",
      quantity: 5,
    });
    expect(addPokelockeBagItem(session, "poke-ball", 3)).toEqual({
      success: true,
      itemId: "poke-ball",
      quantity: 3,
    });
    expect(getPokelockeBagQuantity(session, "poke-ball")).toBe(8);

    expect(removePokelockeBagItem(session, "poke-ball", 6)).toEqual({
      success: true,
      itemId: "poke-ball",
      quantity: 6,
    });
    expect(getPokelockeBagQuantity(session, "poke-ball")).toBe(2);
  });

  it("rejects unknown items and impossible quantities", () => {
    const session = createInitialPokelockeSessionData("bag-reject-seed");
    session.bag = [];

    expect(addPokelockeBagItem(session, "missing-item", 1)).toEqual({ success: false, reason: "unknown-item" });
    expect(addPokelockeBagItem(session, "poke-ball", 0)).toEqual({ success: false, reason: "invalid-quantity" });
    expect(removePokelockeBagItem(session, "poke-ball", 1)).toEqual({
      success: false,
      reason: "insufficient-quantity",
    });
  });

  it("equips one held item per Pokemon and returns swaps to the bag", () => {
    const session = createInitialPokelockeSessionData("equip-seed");
    session.bag = [];

    addPokelockeBagItem(session, "leftovers", 1);
    addPokelockeBagItem(session, "scope-lens", 1);

    expect(equipPokelockeHeldItem(session, 1001, "leftovers")).toEqual({
      success: true,
      equipped: {
        pokemonId: 1001,
        itemId: "leftovers",
      },
    });
    expect(getPokelockeBagQuantity(session, "leftovers")).toBe(0);
    expect(getPokelockeHeldItemSlot(session, 1001)?.itemId).toBe("leftovers");

    expect(equipPokelockeHeldItem(session, 1001, "scope-lens")).toEqual({
      success: true,
      equipped: {
        pokemonId: 1001,
        itemId: "scope-lens",
      },
      returnedItemId: "leftovers",
    });
    expect(getPokelockeBagQuantity(session, "leftovers")).toBe(1);
    expect(getPokelockeBagQuantity(session, "scope-lens")).toBe(0);
    expect(getPokelockeHeldItemSlot(session, 1001)?.itemId).toBe("scope-lens");
  });

  it("unequips held items back to the bag", () => {
    const session = createInitialPokelockeSessionData("unequip-seed");
    session.bag = [];

    addPokelockeBagItem(session, "wide-lens", 1);
    equipPokelockeHeldItem(session, 1001, "wide-lens");

    expect(unequipPokelockeHeldItem(session, 1001)).toEqual({ success: true, itemId: "wide-lens" });
    expect(getPokelockeBagQuantity(session, "wide-lens")).toBe(1);
    expect(getPokelockeHeldItemSlot(session, 1001)).toBeNull();
  });

  it("does not equip non-held items", () => {
    const session = createInitialPokelockeSessionData("non-held-seed");
    session.bag = [];

    addPokelockeBagItem(session, "potion", 1);

    expect(equipPokelockeHeldItem(session, 1001, "potion")).toEqual({ success: false, reason: "not-held-item" });
  });
});
