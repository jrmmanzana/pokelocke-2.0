/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getCoopHost } from "#pokelocke/coop/coop-host";
import { LootShare } from "#pokelocke/coop/loot";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { LootScreen } from "#pokelocke/ui/loot-screen";

const WATCH_MS = 300;

/** Let both players click what they want from the pile, until both have confirmed. */
export async function shareLoot(session: PokelockeSessionData): Promise<void> {
  const share = new LootShare(session);
  const host = getCoopHost();
  const isHere = () => !!host?.isGuestHere;
  let isOver = false;
  let cancel: (() => void) | null = null;

  const update = () => {
    if (isOver) {
      return;
    }
    if (share.isSettled(!host)) {
      isOver = true;
      screen.dismiss();
    } else {
      screen.update(share.getView("own", isHere()));
    }
    // The friend gets to see it, or that there is nothing left to decide.
    cancel?.();
  };
  const screen = new LootScreen(share.getView("own", isHere()), index => {
    share.act("own", index);
    update();
  });
  const askFriend = async () => {
    while (!isOver && host && getCoopHost() === host) {
      const { choice, cancel: call } = host.openLoot(share.getView("partner"));
      cancel = call;
      const answer = await choice;
      cancel = null;
      if (!isOver && answer?.kind === "entry") {
        share.act("partner", answer.index);
        update();
      }
    }
  };

  let wasHere = isHere();
  const watch = window.setInterval(() => {
    if (host && getCoopHost() !== host) {
      // The run was left in the middle of this.
      window.clearInterval(watch);
      return;
    }
    if (wasHere !== isHere()) {
      wasHere = isHere();
      update();
    }
  }, WATCH_MS);
  void askFriend();
  await screen.ask();
  window.clearInterval(watch);
  share.dealOut();
  globalScene.playSound("item_fanfare");
  screen.close();
}
