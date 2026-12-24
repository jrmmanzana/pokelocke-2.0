/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PvpGuest } from "#pokelocke/pvp/guest";
import type { LootView } from "#pokelocke/pvp/protocol";
import { LootScreen } from "#pokelocke/ui/loot-screen";

const WATCH_MS = 50;
/** How long to wait for news before it is clear that everything has been shared out. */
const END_MS = 2500;

/** Pick from the pile on the friend's screen. Clicks show right away, and are sent again if they crossed with news. */
export async function pickLoot(guest: PvpGuest): Promise<void> {
  const getAsk = () => (guest.asks[0]?.loot ? guest.asks[0] : null);
  let view: LootView = getAsk()!.loot!;
  let lastId = "";
  let lastNews = Date.now();
  const clicks = new Map<number, boolean>();

  const show = () =>
    screen.update({
      ...view,
      items: view.items.map((item, index) => ({ ...item, isMine: clicks.get(index) ?? item.isMine })),
    });
  const sendNext = () => {
    const ask = getAsk();
    for (const [index, isMine] of ask ? clicks : []) {
      if (view.items[index]?.isMine !== !isMine) {
        clicks.delete(index);
        continue;
      }
      guest.choose(ask!, { kind: "entry", tab: 0, index });
      return;
    }
  };
  const screen = new LootScreen(view, index => {
    if (index !== null) {
      clicks.set(index, !(clicks.get(index) ?? view.items[index].isMine));
      sendNext();
      show();
      return;
    }
    const ask = getAsk();
    // Nobody confirms something that they have not seen yet.
    if (ask && clicks.size === 0) {
      guest.choose(ask, { kind: "entry", tab: 0, index: null });
    }
  });
  const watch = window.setInterval(() => {
    const ask = getAsk();
    if (ask && ask.id !== lastId) {
      lastId = ask.id;
      view = ask.loot!;
      sendNext();
      show();
    }
    if (ask) {
      lastNews = Date.now();
    } else if (guest.asks.length > 0 || Date.now() - lastNews > END_MS) {
      screen.dismiss();
    }
  }, WATCH_MS);
  await screen.ask();
  window.clearInterval(watch);
  screen.close();
}
