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

const STORAGE_KEY = "pokelocke_pvp_room";
const MODE_KEY = "pokelocke_pvp_mode";

/** Open a room. It stays open when the page is reloaded, until {@linkcode stopHosting}. */
export function startHosting(code = createRoomCode(), openLink?: OpenLink, mode: RoomMode = "boss"): PvpHost {
  getPvpHost()?.close();
  const host = mode === "coop" ? new CoopHost(code, openLink) : new PvpHost(code, openLink);
  setPvpHost(host);
  sessionStorage.setItem(STORAGE_KEY, code);
  sessionStorage.setItem(MODE_KEY, mode);
  return host;
}

export function resumeHosting(): void {
  const code = cleanRoomCode(sessionStorage.getItem(STORAGE_KEY));
  if (code && !getPvpHost()) {
    startHosting(code, undefined, sessionStorage.getItem(MODE_KEY) === "coop" ? "coop" : "boss");
  }
}

export function stopHosting(): void {
  sessionStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(MODE_KEY);
  getPvpHost()?.close();
  setPvpHost(null);
}
