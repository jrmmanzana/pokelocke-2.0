/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { say } from "#pokelocke/ui/menu";

/** The part of the page address that leads to a room. */
export const ROOM_PARAMETER = "room";

export function getInviteLink(code: string): string {
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({ [ROOM_PARAMETER]: code }).toString();
  return url.toString();
}

/**
 * @param isExplained - Whether to tell the player what to do instead if it does not work
 * @returns Whether it worked
 */
export async function copyInviteLink(code: string, isExplained = true): Promise<boolean> {
  const isCopied = await navigator.clipboard.writeText(getInviteLink(code)).then(
    () => true,
    () => false,
  );
  if (!isCopied && isExplained) {
    await say(`Your friend can join with the code ${code}.`);
  }
  return isCopied;
}
