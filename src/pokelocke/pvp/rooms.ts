/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { CoopHost } from "#pokelocke/coop/coop-host";
import { getPvpHost, setPvpHost } from "#pokelocke/pvp/current-host";
import { PvpHost } from "#pokelocke/pvp/host";
import { cleanRoomCode, createRoomCode, type OpenLink } from "#pokelocke/pvp/link";
import type { RoomMode } from "#pokelocke/pvp/protocol";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

const STORAGE_KEY = "pokelocke_pvp_room";
const MODE_KEY = "pokelocke_pvp_mode";

/** Open a room. A new one gets the code of the last one, so that a friend who is still there does not have to move. */
export function startHosting(
  code = getLastCode() ?? createRoomCode(),
  openLink?: OpenLink,
  mode: RoomMode = "boss",
): PvpHost {
  getPvpHost()?.close();
  leaveWithPage(() => getPvpHost()?.close());
  const host = mode === "coop" ? new CoopHost(code, openLink) : new PvpHost(code, openLink);
  setPvpHost(host);
  sessionStorage.setItem(STORAGE_KEY, code);
  sessionStorage.setItem(MODE_KEY, mode);
  return host;
}

let sayGoodbye: (() => void) | null = null;

/** Let the other player know at once if the page is closed or loaded again. */
export function leaveWithPage(leave: () => void): void {
  if (!sayGoodbye) {
    window.addEventListener("pagehide", () => sayGoodbye?.());
    // The browser may bring back the page as it was, but the room is closed by then.
    window.addEventListener("pageshow", ({ persisted }) => persisted && window.location.reload());
  }
  sayGoodbye = leave;
}

function getLastCode(): string | null {
  return cleanRoomCode(sessionStorage.getItem(STORAGE_KEY));
}

/** Open the last room again, after the page was loaded again. */
export function resumeHosting(): void {
  const code = getLastCode();
  if (code && !getPvpHost()) {
    startHosting(code, undefined, sessionStorage.getItem(MODE_KEY) === "coop" ? "coop" : "boss");
  }
}

/** Leave the room for now. */
export function closeRoom(): void {
  getPvpHost()?.close();
  setPvpHost(null);
}

/** Leave the room for good. */
export function stopHosting(): void {
  sessionStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(MODE_KEY);
  closeRoom();
}

/** Write down which room a run belongs to, if it is not played alone. */
export function noteRoom(session: PokelockeSessionData): void {
  const host = getPvpHost();
  if (host) {
    session.room = { code: host.code, mode: host.mode };
  }
}
