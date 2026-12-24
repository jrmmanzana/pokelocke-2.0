/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SpeciesId } from "#enums/species-id";
import type { PokelockeRouteCatchLedgerEntry, PokelockeSessionData } from "#pokelocke/run/run-state";

export function getCurrentPokelockeRouteNodeId(session: PokelockeSessionData | null | undefined): string | null {
  const currentNodeId = session?.currentNodeId;

  // The hidden chamber has a legendary Pokemon to catch.
  return currentNodeId?.startsWith("route-") || currentNodeId === "legendary" ? currentNodeId : null;
}

export function getPokelockeRouteCatchEntry(
  session: PokelockeSessionData | null | undefined,
  routeNodeId = getCurrentPokelockeRouteNodeId(session),
  isPartners = false,
): PokelockeRouteCatchLedgerEntry | null {
  if (!session || !routeNodeId) {
    return null;
  }

  return (
    session.routeCatchLedger.find(entry => entry.routeNodeId === routeNodeId && !!entry.isPartners === isPartners)
    ?? null
  );
}

export function canCatchOnCurrentPokelockeRoute(session: PokelockeSessionData | null | undefined): boolean {
  const routeNodeId = getCurrentPokelockeRouteNodeId(session);

  if (!session || !routeNodeId) {
    return true;
  }

  return !getPokelockeRouteCatchEntry(session, routeNodeId);
}

/** @param isPartners - Whether this is about the friend in a run for two, who has a catch of their own */
export function canThrowBallOnCurrentPokelockeRoute(
  session: PokelockeSessionData | null | undefined,
  isPartners = false,
): boolean {
  const routeNodeId = getCurrentPokelockeRouteNodeId(session);

  if (!session || !routeNodeId) {
    return true;
  }

  const entry = getPokelockeRouteCatchEntry(session, routeNodeId, isPartners);
  return !entry || !entry.caught;
}

export function recordPokelockeRouteCatch(
  session: PokelockeSessionData | null | undefined,
  familyId: SpeciesId,
  speciesId: SpeciesId,
  isPartners = false,
): PokelockeRouteCatchLedgerEntry | null {
  // Families are recorded even off-route, because the dupes clause covers everything the player owns.
  if (session && !session.caughtFamilies.includes(familyId)) {
    session.caughtFamilies.push(familyId);
  }
  return upsertPokelockeRouteCatchEntry(session, familyId, speciesId, true, isPartners);
}

export function recordPokelockeRouteEncounter(
  session: PokelockeSessionData | null | undefined,
  familyId: SpeciesId,
  speciesId: SpeciesId,
  isPartners = false,
): PokelockeRouteCatchLedgerEntry | null {
  return upsertPokelockeRouteCatchEntry(session, familyId, speciesId, false, isPartners);
}

function upsertPokelockeRouteCatchEntry(
  session: PokelockeSessionData | null | undefined,
  familyId: SpeciesId,
  speciesId: SpeciesId,
  caught: boolean,
  isPartners: boolean,
): PokelockeRouteCatchLedgerEntry | null {
  const routeNodeId = getCurrentPokelockeRouteNodeId(session);

  if (!session || !routeNodeId) {
    return null;
  }

  const existingEntry = getPokelockeRouteCatchEntry(session, routeNodeId, isPartners);
  if (existingEntry) {
    if (existingEntry.caught && !caught) {
      return existingEntry;
    }

    existingEntry.caught ||= caught;
    existingEntry.familyId = familyId;
    existingEntry.speciesId = speciesId;
    return existingEntry;
  }

  const entry = {
    routeNodeId,
    familyId,
    speciesId,
    caught,
    ...(isPartners ? { isPartners } : {}),
  };
  session.routeCatchLedger.push(entry);
  return entry;
}
