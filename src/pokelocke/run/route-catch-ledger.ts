/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SpeciesId } from "#enums/species-id";
import type { PokelockeRouteCatchLedgerEntry, PokelockeSessionData } from "#pokelocke/run/run-state";

export function getCurrentPokelockeRouteNodeId(session: PokelockeSessionData | null | undefined): string | null {
  const currentNodeId = session?.currentNodeId;

  return currentNodeId?.startsWith("route-") ? currentNodeId : null;
}

export function getPokelockeRouteCatchEntry(
  session: PokelockeSessionData | null | undefined,
  routeNodeId = getCurrentPokelockeRouteNodeId(session),
): PokelockeRouteCatchLedgerEntry | null {
  if (!session || !routeNodeId) {
    return null;
  }

  return session.routeCatchLedger.find(entry => entry.routeNodeId === routeNodeId) ?? null;
}

export function canCatchOnCurrentPokelockeRoute(session: PokelockeSessionData | null | undefined): boolean {
  const routeNodeId = getCurrentPokelockeRouteNodeId(session);

  if (!session || !routeNodeId) {
    return true;
  }

  return !getPokelockeRouteCatchEntry(session, routeNodeId);
}

export function canThrowBallOnCurrentPokelockeRoute(session: PokelockeSessionData | null | undefined): boolean {
  const routeNodeId = getCurrentPokelockeRouteNodeId(session);

  if (!session || !routeNodeId) {
    return true;
  }

  const entry = getPokelockeRouteCatchEntry(session, routeNodeId);
  return !entry || !entry.caught;
}

export function recordPokelockeRouteCatch(
  session: PokelockeSessionData | null | undefined,
  familyId: SpeciesId,
  speciesId: SpeciesId,
): PokelockeRouteCatchLedgerEntry | null {
  // Families are recorded even off-route, because the dupes clause covers everything the player owns.
  if (session && !session.caughtFamilies.includes(familyId)) {
    session.caughtFamilies.push(familyId);
  }
  return upsertPokelockeRouteCatchEntry(session, familyId, speciesId, true);
}

export function recordPokelockeRouteEncounter(
  session: PokelockeSessionData | null | undefined,
  familyId: SpeciesId,
  speciesId: SpeciesId,
): PokelockeRouteCatchLedgerEntry | null {
  return upsertPokelockeRouteCatchEntry(session, familyId, speciesId, false);
}

function upsertPokelockeRouteCatchEntry(
  session: PokelockeSessionData | null | undefined,
  familyId: SpeciesId,
  speciesId: SpeciesId,
  caught: boolean,
): PokelockeRouteCatchLedgerEntry | null {
  const routeNodeId = getCurrentPokelockeRouteNodeId(session);

  if (!session || !routeNodeId) {
    return null;
  }

  const existingEntry = getPokelockeRouteCatchEntry(session, routeNodeId);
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
  };
  session.routeCatchLedger.push(entry);
  return entry;
}
