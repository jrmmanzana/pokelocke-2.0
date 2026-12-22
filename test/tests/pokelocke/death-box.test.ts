import { SpeciesId } from "#enums/species-id";
import {
  addPokelockeDeathEntry,
  getPokelockeDeadPokemonIds,
  getPokelockeDeathBoxMessage,
  isPokemonInDeathBox,
} from "#pokelocke/run/death-box";
import type { PokelockeDeathBoxEntry, PokelockeSessionData } from "#pokelocke/run/run-state";
import { describe, expect, it } from "vitest";

function createSession(): PokelockeSessionData {
  return {
    deathBox: [],
  } as unknown as PokelockeSessionData;
}

function createEntry(pokemonId: number): PokelockeDeathBoxEntry {
  return {
    pokemon: { id: pokemonId, species: SpeciesId.BULBASAUR, formIndex: 0 } as PokelockeDeathBoxEntry["pokemon"],
    levelDied: 10,
    battleNodeId: "route-1",
  };
}

describe("Pokelocke death box", () => {
  it("records death entries once by Pokemon id", () => {
    const session = createSession();

    expect(addPokelockeDeathEntry(session, createEntry(1))).toBe(true);
    expect(addPokelockeDeathEntry(session, createEntry(1))).toBe(false);

    expect(session.deathBox).toHaveLength(1);
    expect(isPokemonInDeathBox(session, 1)).toBe(true);
    expect(isPokemonInDeathBox(session, 2)).toBe(false);
  });

  it("returns a dead Pokemon id set for town systems", () => {
    const session = createSession();
    addPokelockeDeathEntry(session, createEntry(4));
    addPokelockeDeathEntry(session, createEntry(7));

    expect(getPokelockeDeadPokemonIds(session)).toEqual(new Set([4, 7]));
  });

  it("formats an empty death box message", () => {
    expect(getPokelockeDeathBoxMessage(createSession())).toBe("The death box is empty.");
  });

  it("formats death box entries for the town menu", () => {
    const session = createSession();
    addPokelockeDeathEntry(session, {
      ...createEntry(1),
      cause: "Knocked out by Charmander",
    });

    expect(getPokelockeDeathBoxMessage(session)).toBe(
      "Death Box$Bulbasaur fell at Lv. 10 in route-1. Knocked out by Charmander.",
    );
  });
});
