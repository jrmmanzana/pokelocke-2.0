import { PokeballType } from "#enums/pokeball";
import { addPokelockeBagItem } from "#pokelocke/items/bag";
import {
  getPokelockePokeballItemId,
  getPokelockePokeballQuantity,
  spendPokelockePokeball,
} from "#pokelocke/items/pokeball-bag";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { describe, expect, it } from "vitest";

describe("Pokelocke Poke Ball bag adapter", () => {
  it("maps engine Poke Ball types to bag item ids", () => {
    expect(getPokelockePokeballItemId(PokeballType.POKEBALL)).toBe("poke-ball");
    expect(getPokelockePokeballItemId(PokeballType.GREAT_BALL)).toBe("great-ball");
    expect(getPokelockePokeballItemId(PokeballType.ULTRA_BALL)).toBe("ultra-ball");
    expect(getPokelockePokeballItemId(PokeballType.ROGUE_BALL)).toBe("rogue-ball");
    expect(getPokelockePokeballItemId(PokeballType.MASTER_BALL)).toBe("master-ball");
    expect(getPokelockePokeballItemId(PokeballType.LUXURY_BALL)).toBeNull();
  });

  it("reads and spends Poke Balls from the Pokelocke bag", () => {
    const session = createInitialPokelockeSessionData("pokeball-bag-seed");
    addPokelockeBagItem(session, "great-ball", 2);

    expect(getPokelockePokeballQuantity(session, PokeballType.GREAT_BALL)).toBe(2);
    expect(spendPokelockePokeball(session, PokeballType.GREAT_BALL)).toBe(true);
    expect(getPokelockePokeballQuantity(session, PokeballType.GREAT_BALL)).toBe(1);
    expect(spendPokelockePokeball(session, PokeballType.GREAT_BALL)).toBe(true);
    expect(spendPokelockePokeball(session, PokeballType.GREAT_BALL)).toBe(false);
  });
});
