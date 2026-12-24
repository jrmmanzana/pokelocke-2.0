/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MoveId } from "#enums/move-id";
import { peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** Two friends share one stock: there is one of everything, except for balls and medicine. */
export function isSoldOut(session: PokelockeSessionData, key: string): boolean {
  const sold = session.coop?.sold;
  return !!sold && sold.nodeId === getTownId(session) && sold.keys.includes(key);
}

/** Take something off the shelf. Alone, there is always more of it. */
export function takeOffShelf(session: PokelockeSessionData, key: string): void {
  if (!session.coop) {
    return;
  }
  const nodeId = getTownId(session);
  if (session.coop.sold?.nodeId !== nodeId) {
    session.coop.sold = { nodeId, keys: [] };
  }
  session.coop.sold.keys.push(key);
}

export function getTmKey(moveId: MoveId): string {
  return `tm-${moveId}`;
}

/** Towns have no name. What tells them apart is where they lead. */
function getTownId(session: PokelockeSessionData): string {
  return peekNextPokelockeBattle(session)?.node.id ?? "";
}
