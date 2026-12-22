import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { buyBasicMartItem, getBasicMartItems, getBasicMartPurchaseMessage } from "#pokelocke/town/basic-mart";
import { describe, expect, it } from "vitest";

describe("Pokelocke basic mart", () => {
  it("filters generated inventory to supported MVP mart items", () => {
    expect(getBasicMartItems(["poke-ball", "potion"])).toEqual([
      {
        id: "poke-ball",
        label: "Poke Ball x5",
        price: 200,
        itemId: "poke-ball",
        quantity: 5,
      },
    ]);
  });

  it("buys a Poke Ball pack into the bag with money", () => {
    const session = createInitialPokelockeSessionData("mart-seed");
    const state = {
      money: 300,
      session,
    };

    const result = buyBasicMartItem(state, ["poke-ball"], "poke-ball");

    expect(result).toMatchObject({ success: true, newMoney: 100, addedQuantity: 5 });
    expect(state.money).toBe(100);
    expect(session.bag).toEqual([{ itemId: "poke-ball", quantity: 5 }]);
    expect(getBasicMartPurchaseMessage(result)).toBe("Bought Poke Ball x5.");
  });

  it("rejects purchases without enough money", () => {
    const session = createInitialPokelockeSessionData("mart-poor-seed");
    const result = buyBasicMartItem(
      {
        money: 100,
        session,
      },
      ["poke-ball"],
      "poke-ball",
    );

    expect(result).toEqual({ success: false, reason: "insufficient-funds" });
    expect(getBasicMartPurchaseMessage(result)).toBe("You do not have enough money.");
  });
});
