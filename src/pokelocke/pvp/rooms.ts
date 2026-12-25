/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { CoopHost } from "#pokelocke/coop/coop-host";
import { getPvpHost, setPvpHost } from "#pokelocke/pvp/current-host";
import { PvpHost } from "#pokelocke/pvp/host";
import { cleanRoomCode, createRoomCode, type OpenLink } from "#pokelocke/pvp/link";
import type { RoomKind } from "#pokelocke/pvp/protocol";
import { WatchHost } from "#pokelocke/pvp/watch-host";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

const STORAGE_KEY = "pokelocke_pvp_room";
const MODE_KEY = "pokelocke_pvp_mode";

/**
 * Open a room. A new one gets the code of the last one, so that a friend who is still there does not have to move.
 * Whoever only came to watch does not end up in a run for two that way, and the other way round.
 */
export function startHosting(lastCode?: string, openLink?: OpenLink, mode: RoomKind = "boss"): PvpHost {
  const code = lastCode ?? getLastCode(mode === "watch") ?? createRoomCode();
  getPvpHost()?.close();
  leaveWithPage(() => getPvpHost()?.close());
  const Host = { boss: PvpHost, coop: CoopHost, watch: WatchHost }[mode];
  const host = new Host(code, openLink);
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

function getLastKind(): RoomKind {
  const kind = sessionStorage.getItem(MODE_KEY);
  return kind === "coop" || kind === "watch" ? kind : "boss";
}

function getLastCode(isForWatching: boolean): string | null {
  return (getLastKind() === "watch") === isForWatching ? cleanRoomCode(sessionStorage.getItem(STORAGE_KEY)) : null;
}

/** Open the last room again, after the page was loaded again. */
export function resumeHosting(): void {
  const kind = getLastKind();
  const code = getLastCode(kind === "watch");
  if (code && !getPvpHost()) {
    startHosting(code, undefined, kind);
  }
}

/** Let those who watched before go on watching, when the player goes on alone. */
export function resumeWatching(): void {
  if (getLastKind() === "watch") {
    resumeHosting();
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
  if (host && host.mode !== "watch") {
    session.room = { code: host.code, mode: host.mode };
  }
}
