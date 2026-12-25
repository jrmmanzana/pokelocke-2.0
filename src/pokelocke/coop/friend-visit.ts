/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { showPartnerTown } from "#pokelocke/coop/partner-town";
import { getAmounts, getPartnerMoney, sendMoney } from "#pokelocke/coop/purse";
import { carryOutTrade, describeOffer, getTradables, getTradeProblem } from "#pokelocke/coop/trade";
import { handOver } from "#pokelocke/items/bag";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import type { PokelockeSessionData, TradeOffer } from "#pokelocke/run/run-state";
import { formatPrice } from "#pokelocke/ui/format";
import { choose, confirmChoice, say } from "#pokelocke/ui/menu";

/** What whoever runs the game can do with their friend in town. */
export async function visitFriend(session: PokelockeSessionData): Promise<void> {
  const coop = session.coop!;
  while (true) {
    const { offer } = coop;
    const purses = `You have ${formatPrice(globalScene.money)}, your friend has ${formatPrice(getPartnerMoney(session))}.`;
    const action = await choose<"answer" | "withdraw" | "trade" | "money" | "item" | null>(purses, [
      ...(offer?.by === "partner" ? [{ label: "Look at their offer", value: "answer" } as const] : []),
      ...(offer?.by === "own" ? [{ label: "Take back your offer", value: "withdraw" } as const] : []),
      ...(offer ? [] : [{ label: "Offer a trade", value: "trade" } as const]),
      { label: "Send money", value: "money" },
      { label: "Give an item", value: "item" },
      { label: "Back", value: null },
    ]);
    switch (action) {
      case "answer":
        await answerOffer(session);
        break;
      case "withdraw":
        coop.offer = undefined;
        break;
      case "trade":
        await makeOffer(session);
        break;
      case "item":
        await giveItem(session);
        break;
      case "money":
        await giveMoney(session);
        break;
      default:
        return;
    }
    showPartnerTown();
  }
}

async function giveMoney(session: PokelockeSessionData): Promise<void> {
  const amount = await choose<number>("How much do you want to send?", [
    ...getAmounts(globalScene.money).map(value => ({ label: formatPrice(value), value })),
    { label: "Back", value: 0 },
  ]);
  if (sendMoney(session, "own", amount)) {
    globalScene.playSound("se/buy");
  }
}

async function giveItem(session: PokelockeSessionData): Promise<void> {
  const itemId = await choose<string | null>("What do you want to give away?", [
    ...session.bag.map(entry => ({
      label: `${getPokelockeItemLabel(entry.itemId)} x${entry.quantity}`,
      value: entry.itemId,
    })),
    { label: "Back", value: null },
  ]);
  if (itemId && handOver(session, "own", itemId)) {
    globalScene.playSound("item_fanfare");
  }
}

async function answerOffer(session: PokelockeSessionData): Promise<void> {
  const coop = session.coop!;
  const { offer } = coop;
  if (!offer) {
    return;
  }
  const isAccepted = await confirmChoice(`Your friend offers ${describeOffer(session, offer)}.`, "Accept", "Decline");
  if (coop.offer !== offer) {
    await say("Your friend took the offer back.");
    return;
  }
  coop.offer = undefined;
  if (isAccepted) {
    await carryOut(session, offer);
  }
}

async function carryOut(session: PokelockeSessionData, offer: TradeOffer): Promise<void> {
  const problem = getTradeProblem(session, offer);
  if (problem) {
    await say(problem);
  } else if (carryOutTrade(session, offer)) {
    globalScene.playSound("item_fanfare");
    await say("It's a deal! Take good care of each other's Pokemon.");
  }
}

async function makeOffer(session: PokelockeSessionData): Promise<void> {
  const pick = (prompt: string, ofPartner: boolean) =>
    choose<number | null>(prompt, [
      ...getTradables(session, ofPartner).map(({ id, name, level, isAlong }) => ({
        label: `${name} Lv. ${level}${isAlong ? "" : " (box)"}`,
        value: id,
      })),
      { label: ofPartner ? "Nothing, it's a present" : "Back", value: null },
    ]);
  const gives = await pick("Who do you want to give away?", false);
  if (gives === null) {
    return;
  }
  const offer: TradeOffer = { by: "own", gives, wants: await pick("Who do you want for it?", true) };
  const problem = getTradeProblem(session, offer);
  if (problem) {
    await say(problem);
    return;
  }
  if (!(await confirmChoice(`Offer ${describeOffer(session, offer)}?`))) {
    return;
  }
  const host = getPvpHost();
  if (!host) {
    await carryOut(session, offer);
  } else if (session.coop!.offer) {
    await say("Your friend has just made you an offer. Look at that first.");
  } else {
    session.coop!.offer = offer;
    await say(host.isGuestHere ? "Your friend can see your offer now." : "Your friend will see it when they are back.");
  }
}
