import { modifierTypes } from "#data/data-lists";
import type { Pokemon } from "#field/pokemon";
import type { PokemonHeldItemModifier } from "#modifiers/modifier";
import { initModifierTypes } from "#modifiers/modifier-type";
import {
  hasPokelockeOccupiedHeldItemSlot,
  type PokelockeHeldItemBridgeScene,
  syncPokelockeHeldItemModifiers,
} from "#pokelocke/items/held-item-bridge";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { beforeAll, describe, expect, it } from "vitest";

describe("Pokelocke held item bridge", () => {
  beforeAll(() => {
    initModifierTypes();
  });

  it("replaces stale player held modifiers with one equipped Pokelocke held item", () => {
    const session = createInitialPokelockeSessionData("bridge-seed");
    session.heldItemSlots.push({ pokemonId: 1001, itemId: "leftovers" });

    const pokemon = { id: 1001 } as Pokemon;
    const staleModifier = modifierTypes.SCOPE_LENS().newModifier(pokemon) as PokemonHeldItemModifier;
    const scene: PokelockeHeldItemBridgeScene = {
      pokelocke: session,
      modifiers: [staleModifier],
      getPlayerParty: () => [pokemon],
      addModifier: modifier => {
        scene.modifiers.push(modifier);
        return true;
      },
      removeModifier: modifier => {
        const index = scene.modifiers.indexOf(modifier);
        if (index < 0) {
          return false;
        }
        scene.modifiers.splice(index, 1);
        return true;
      },
      updateModifiers: () => {},
    };

    expect(syncPokelockeHeldItemModifiers(scene)).toBe(1);
    expect(scene.modifiers).toHaveLength(1);
    expect(scene.modifiers[0].type.iconImage).toBe("leftovers");
    expect(scene.modifiers[0].stackCount).toBe(1);
  });

  it("detects occupied normal held item slots", () => {
    const pokemon = {
      id: 1001,
      getHeldItems: () => [modifierTypes.WIDE_LENS().newModifier({ id: 1001 } as Pokemon) as PokemonHeldItemModifier],
    } as Pokemon;

    expect(hasPokelockeOccupiedHeldItemSlot(pokemon)).toBe(true);
  });
});
