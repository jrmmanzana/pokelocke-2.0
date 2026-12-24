/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { isCoop } from "#pokelocke/coop/owners";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/**
 * Share out what two friends have earned together.
 * @returns What is left for whoever runs the game. Alone, that is everything
 */
export function shareEarnings(amount: number, session = globalScene.pokelocke): number {
  if (!session?.coop) {
    return amount;
  }
  const share = Math.floor(amount / 2);
  session.coop.partnerMoney = getPartnerMoney(session) + share;
  return amount - share;
}

export function getPartnerMoney({ coop }: PokelockeSessionData): number {
  return coop?.partnerMoney ?? 0;
}

/** Take money from the friend. */
export function payAsPartner(session: PokelockeSessionData, cost: number): boolean {
  const money = getPartnerMoney(session);
  if (!session.coop || cost > money) {
    return false;
  }
  session.coop.partnerMoney = money - cost;
  return true;
}

/** What the two can spend together. Alone, that is what the player has. */
export function getJointMoney(session: PokelockeSessionData): number {
  return globalScene.money + getPartnerMoney(session);
}

/** Pay for something together, half each. Whoever has more helps out if the other one is short. */
export function payTogether(session: PokelockeSessionData, cost: number): boolean {
  if (getJointMoney(session) < cost) {
    return false;
  }
  const half = Math.min(getPartnerMoney(session), Math.floor(cost / 2));
  const own = Math.min(globalScene.money, cost - half);
  payAsPartner(session, cost - own);
  globalScene.money -= own;
  globalScene.updateMoneyText();
  return true;
}

/** Hand money to the other player. */
export function sendMoney(session: PokelockeSessionData, by: "own" | "partner", amount: number): boolean {
  if (!session.coop || amount <= 0) {
    return false;
  }
  if (by === "partner") {
    if (!payAsPartner(session, amount)) {
      return false;
    }
    globalScene.money += amount;
  } else {
    if (globalScene.money < amount) {
      return false;
    }
    globalScene.money -= amount;
    session.coop.partnerMoney = getPartnerMoney(session) + amount;
  }
  globalScene.updateMoneyText();
  return true;
}

/** Amounts to choose from, ending with everything there is. */
export function getAmounts(money: number): number[] {
  return [...[100, 500, 1000, 2500, 5000, 10_000].filter(amount => amount < money), ...(money > 0 ? [money] : [])];
}

/** Money that only whoever runs the game gets, such as for what they sell. */
export function earnAlone(amount: number): void {
  if (isCoop()) {
    globalScene.money += amount;
    globalScene.updateMoneyText();
  } else {
    globalScene.addMoney(amount);
  }
}
