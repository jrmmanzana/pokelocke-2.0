import { SpeciesId } from "#enums/species-id";
import {
  canCatchOnCurrentPokelockeRoute,
  canThrowBallOnCurrentPokelockeRoute,
  getCurrentPokelockeRouteNodeId,
  getPokelockeRouteCatchEntry,
  recordPokelockeRouteCatch,
  recordPokelockeRouteEncounter,
} from "#pokelocke/run/route-catch-ledger";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { describe, expect, it } from "vitest";

function createSession(currentNodeId = "route-1"): PokelockeSessionData {
  return {
    currentNodeId,
    routeCatchLedger: [],
    caughtFamilies: [],
  } as unknown as PokelockeSessionData;
}

describe("Pokelocke route catch ledger", () => {
  it("detects the current route node", () => {
    expect(getCurrentPokelockeRouteNodeId(createSession("route-2"))).toBe("route-2");
    expect(getCurrentPokelockeRouteNodeId(createSession("gym-1"))).toBeNull();
  });

  it("allows a catch before the route has a ledger entry", () => {
    expect(canCatchOnCurrentPokelockeRoute(createSession())).toBe(true);
  });

  it("records the route catch and blocks future catches on that route", () => {
    const session = createSession();

    const entry = recordPokelockeRouteCatch(session, SpeciesId.BULBASAUR, SpeciesId.IVYSAUR);

    expect(entry).toEqual({
      routeNodeId: "route-1",
      familyId: SpeciesId.BULBASAUR,
      speciesId: SpeciesId.IVYSAUR,
      caught: true,
    });
    expect(getPokelockeRouteCatchEntry(session)).toBe(entry);
    expect(canCatchOnCurrentPokelockeRoute(session)).toBe(false);
  });

  it("records an uncaught encounter before capture succeeds", () => {
    const session = createSession();

    const entry = recordPokelockeRouteEncounter(session, SpeciesId.BULBASAUR, SpeciesId.BULBASAUR);

    expect(entry).toEqual({
      routeNodeId: "route-1",
      familyId: SpeciesId.BULBASAUR,
      speciesId: SpeciesId.BULBASAUR,
      caught: false,
    });
    expect(canCatchOnCurrentPokelockeRoute(session)).toBe(false);
    expect(canThrowBallOnCurrentPokelockeRoute(session)).toBe(true);
  });

  it("upgrades an encounter entry when the catch succeeds", () => {
    const session = createSession();

    recordPokelockeRouteEncounter(session, SpeciesId.BULBASAUR, SpeciesId.BULBASAUR);
    const entry = recordPokelockeRouteCatch(session, SpeciesId.BULBASAUR, SpeciesId.IVYSAUR);

    expect(session.routeCatchLedger).toHaveLength(1);
    expect(entry).toEqual({
      routeNodeId: "route-1",
      familyId: SpeciesId.BULBASAUR,
      speciesId: SpeciesId.IVYSAUR,
      caught: true,
    });
    expect(canThrowBallOnCurrentPokelockeRoute(session)).toBe(false);
  });

  it("keeps each route independent", () => {
    const session = createSession("route-1");
    recordPokelockeRouteCatch(session, SpeciesId.BULBASAUR, SpeciesId.BULBASAUR);

    session.currentNodeId = "route-2";

    expect(canCatchOnCurrentPokelockeRoute(session)).toBe(true);
  });

  it("does not record catches outside route nodes", () => {
    const session = createSession("gym-1");

    expect(recordPokelockeRouteCatch(session, SpeciesId.BULBASAUR, SpeciesId.BULBASAUR)).toBeNull();
    expect(session.routeCatchLedger).toEqual([]);
  });
});
