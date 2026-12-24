/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { askBoth, decideAsOwner } from "#pokelocke/coop/deciding";
import { getPartnerMoney, payAsPartner } from "#pokelocke/coop/purse";
import { addPokelockeBagItem, asPartner } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import type { Answer } from "#pokelocke/pvp/protocol";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import type { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { formatPrice } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";

interface Offer {
  itemId: string;
  price: number;
}

/**
 * Two friends buy from the same few things, each with their own money and at the same time.
 * Whoever leaves is not asked again. If both want the same thing, they have to talk about it.
 * @param stock - What there is to buy. What is sold is taken out of it
 */
export async function haggleTogether(
  session: PokelockeSessionData,
  screen: EncounterScreen,
  stock: Offer[],
): Promise<void> {
  const isBuying = { own: true, partner: true };
  const list = (money: number): Answer[] => [
    ...stock.map(({ itemId, price }) => ({
      label: getPokelockeItemLabel(itemId),
      icon: getItemFrame(itemId),
      detail: formatPrice(price),
      description: getPokelockeItemDefinition(itemId)!.description,
      dimmed: money < price,
    })),
    { label: "Leave" },
  ];
  const ask = (message: string, money: number) => ({
    text: `${message} You have ${formatPrice(money)}.`,
    options: list(money),
  });
  let message = "What will it be?";
  while (stock.length > 0 && (isBuying.own || isBuying.partner)) {
    const own = ask(message, globalScene.money);
    const partners = ask(message, getPartnerMoney(session));
    const leaving = stock.length;
    let mine = leaving;
    let theirs = leaving;
    if (isBuying.own && isBuying.partner) {
      const [first, second] = await askBoth(screen, own, partners);
      mine = first;
      // Nobody spends the money of a friend who is not there.
      theirs = second ?? leaving;
    } else {
      const { text, options } = isBuying.own ? own : partners;
      const picks = options.map((option, value) => ({ ...option, value }));
      const picked = await decideAsOwner(screen, isBuying.partner, text, picks, () => leaving);
      [mine, theirs] = isBuying.own ? [picked, leaving] : [leaving, picked];
    }
    isBuying.own &&= mine !== leaving;
    isBuying.partner &&= theirs !== leaving;
    if (mine === theirs && mine !== leaving) {
      message = `You both want the ${getPokelockeItemLabel(stock[mine].itemId)}, but I only have one! Talk it over.`;
      continue;
    }
    const [wanted, partnersWanted] = [stock[mine], stock[theirs]];
    const sold: string[] = [];
    const hand = (buyer: PokelockeSessionData, itemId: string) => {
      addPokelockeBagItem(buyer, itemId, 1);
      sold.push(itemId);
    };
    if (wanted && globalScene.money >= wanted.price) {
      globalScene.money -= wanted.price;
      globalScene.updateMoneyText();
      hand(session, wanted.itemId);
    }
    if (partnersWanted && payAsPartner(session, partnersWanted.price)) {
      hand(asPartner(session), partnersWanted.itemId);
    }
    for (const itemId of sold) {
      stock.splice(
        stock.findIndex(offer => offer.itemId === itemId),
        1,
      );
    }
    if (sold.length > 0) {
      globalScene.playSound("se/buy");
      message = `Sold: ${sold.map(getPokelockeItemLabel).join(" and ")}! Anything else?`;
    } else {
      message = wanted || partnersWanted ? "Come on, that is not enough." : "Anything else?";
    }
  }
}
