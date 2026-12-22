/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { rollItem, rollStock } from "#pokelocke/content/item-odds";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import { peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData, PokelockeTmOffer } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getHeldItemStock } from "#pokelocke/town/shop-inventory";
import { getTmsOnSale } from "#pokelocke/town/tm-stock";
import { hasTownUpgrade } from "#pokelocke/town/town-upgrades";

/** Badges the player has in the towns where the guaranteed mall can be. */
const FIRST_MALL_BADGES = [2, 3];
/** The same for the second mall, which only some runs have. */
const SECOND_MALL_BADGES = [5, 6, 7, 8];
const SECOND_MALL_CHANCE = 50;

/** Chance, in percent, that a Pokemart sells something it normally does not. */
const SPECIAL_CHANCE = 45;
const SPECIAL_HELD_ITEMS = 6;
const SPECIAL_TMS = 4;

export type ShopSpecial = "heldItems" | "tms" | "evolutions";
const SPECIALS: readonly ShopSpecial[] = ["heldItems", "tms", "evolutions"];

/** What the shop of a town sells besides supplies. */
export interface TownShop {
  isMall: boolean;
  /** What a Pokemart has in stock for this visit only. */
  special: ShopSpecial | null;
  heldItems: string[];
  tms: PokelockeTmOffer[];
  hasEvolutions: boolean;
  hasReminder: boolean;
}

/** The towns that have a mall, by the node they come before. */
export function getMallNodeIds({ runSeed, generatedPlan }: PokelockeSessionData): string[] {
  const picker = new SeededPicker(`${runSeed}-malls`);
  const pickTown = (badges: readonly number[]) =>
    picker.pick(
      generatedPlan.nodes.filter(node => node.townBefore && badges.includes(countBadges(generatedPlan.nodes, node))),
    ).id;
  const malls = [pickTown(FIRST_MALL_BADGES)];
  if (picker.nextInt(100) < SECOND_MALL_CHANCE) {
    malls.push(pickTown(SECOND_MALL_BADGES));
  }
  return malls;
}

/** Badges earned by the time a node is reached. */
function countBadges(nodes: readonly PokelockeNodePlan[], node: PokelockeNodePlan): number {
  return nodes.slice(0, nodes.indexOf(node)).filter(({ badgeNumber }) => badgeNumber !== undefined).length;
}

/**
 * The shop of the town the player is in. It only depends on the run and on unlocked upgrades,
 * so leaving and reloading never change what is for sale.
 */
export function getTownShop(session: PokelockeSessionData, system: PokelockeSystemData): TownShop {
  const { badges, generatedPlan } = session;
  const nodeId = peekNextPokelockeBattle(session)?.node.id ?? "";
  const stockPicker = new SeededPicker(`${session.runSeed}-${nodeId}-stock`);
  if (getMallNodeIds(session).includes(nodeId)) {
    return {
      isMall: true,
      special: null,
      heldItems: rollStock(stockPicker, getHeldItemStock(true), "mall", badges),
      tms: getTmsOnSale(generatedPlan.tmStock, badges, 2),
      hasEvolutions: true,
      hasReminder: true,
    };
  }

  const shop: TownShop = {
    isMall: false,
    special: null,
    heldItems: hasTownUpgrade(system, "held-item-shop")
      ? rollStock(stockPicker, getHeldItemStock(hasTownUpgrade(system, "advanced-stock")), "mart", badges)
      : [],
    tms: hasTownUpgrade(system, "tm-shop") ? getTmsOnSale(generatedPlan.tmStock, badges) : [],
    hasEvolutions: hasTownUpgrade(system, "evolution-shop"),
    hasReminder: hasTownUpgrade(system, "move-relearner"),
  };
  const picker = new SeededPicker(`${session.runSeed}-${nodeId}-shop`);
  if (badges === 0 || picker.nextInt(100) >= SPECIAL_CHANCE) {
    return shop;
  }

  const missingItems = getHeldItemStock(true).filter(itemId => !shop.heldItems.includes(itemId));
  const isMissing: Record<ShopSpecial, boolean> = {
    heldItems: !hasTownUpgrade(system, "advanced-stock") || shop.heldItems.length === 0,
    tms: shop.tms.length === 0,
    evolutions: !shop.hasEvolutions,
  };
  shop.special = picker.pickUnique(SPECIALS, SPECIALS.length).find(special => isMissing[special]) ?? null;
  if (shop.special === "heldItems") {
    const extras: string[] = [];
    while (extras.length < SPECIAL_HELD_ITEMS) {
      const itemId = rollItem(
        picker,
        missingItems.filter(candidate => !extras.includes(candidate)),
        "trainer",
        badges,
      );
      if (!itemId) {
        break;
      }
      extras.push(itemId);
    }
    shop.heldItems = [...extras, ...shop.heldItems];
  } else if (shop.special === "tms") {
    shop.tms = picker.pickUnique(getTmsOnSale(generatedPlan.tmStock, badges), SPECIAL_TMS);
  } else if (shop.special === "evolutions") {
    shop.hasEvolutions = true;
  }
  return shop;
}
