/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PvpHost } from "#pokelocke/pvp/host";

// On its own, because battle code that knows nothing else about rooms has to ask for it.
let host: PvpHost | null = null;

/** The room in which a friend plays the opponents, if there is one. */
export function getPvpHost(): PvpHost | null {
  return host;
}

export function setPvpHost(newHost: PvpHost | null): void {
  host = newHost;
}
