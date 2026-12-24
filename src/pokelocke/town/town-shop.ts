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
import { addDefog, getTmsOnSale } from "#pokelocke/town/tm-stock";
import { hasTownUpgrade } from "#pokelocke/town/town-upgrades";

/** Badges the player has in the towns where the guaranteed mall can be. */
const FIRST_MALL_BADGES = [2, 3];
/** The same for the second mall, which only some runs have. */
const SECOND_MALL_BADGES = [5, 6, 7, 8];
const SECOND_MALL_CHANCE = 50;

/** Chance, in percent, that a Pokemart sells something it normally does not. */
const SPECIAL_CHANCE = 45;
/** Chance, in percent, that a shop has any one of the evolution items that the player can use. */
const EVOLUTION_ITEM_CHANCES = { mart: 30, upgraded: 55, mall: 100 } as const;
/** The same for what a battle power needs, and how many of those there can be for each power. */
const POWER_ITEM_CHANCES = { mart: 30, mall: 100 } as const;
const MAX_POWER_ITEMS = { mart: 2, mall: 4 } as const;
const SPECIAL_HELD_ITEMS = 6;
const SPECIAL_TMS = 4;

export type ShopSpecial = "heldItems" | "tms";
const SPECIALS: readonly ShopSpecial[] = ["heldItems", "tms"];

/** What the shop of a town sells besides supplies. */
export interface TownShop {
  isMall: boolean;
  /** What a Pokemart has in stock for this visit only. */
  special: ShopSpecial | null;
  heldItems: string[];
  tms: PokelockeTmOffer[];
  /** Evolution items for the Pokemon that the player has. */
  evolutionItems: string[];
  /** Mega Stones, Z-Crystals and the like, for the battle powers of the run. */
  powerItems: string[];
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
 * @param usefulItems - The evolution items that the player can use. Shops do not bother with others
 * @param powerItems - The items that the player could use with each battle power
 */
export function getTownShop(
  session: PokelockeSessionData,
  system: PokelockeSystemData,
  usefulItems: readonly string[] = [],
  powerItems: readonly (readonly string[])[] = [],
): TownShop {
  const { badges, generatedPlan } = session;
  const nodeId = peekNextPokelockeBattle(session)?.node.id ?? "";
  const stockPicker = new SeededPicker(`${session.runSeed}-${nodeId}-stock`);
  // Each item has a roll of its own, so that nothing comes or goes when the party changes.
  const rollEvolutionItems = (chance: number) =>
    usefulItems.filter(itemId => new SeededPicker(`${session.runSeed}-${nodeId}-${itemId}`).nextInt(100) < chance);
  const rollPowerItems = (kind: "mart" | "mall") =>
    powerItems.flatMap(items =>
      items
        .map(itemId => ({ itemId, roll: new SeededPicker(`${session.runSeed}-${nodeId}-${itemId}`).nextInt(100) }))
        .filter(({ roll }) => roll < POWER_ITEM_CHANCES[kind])
        .sort((a, b) => a.roll - b.roll)
        .slice(0, MAX_POWER_ITEMS[kind])
        .map(({ itemId }) => itemId),
    );
  if (getMallNodeIds(session).includes(nodeId)) {
    return {
      isMall: true,
      special: null,
      heldItems: rollStock(stockPicker, getHeldItemStock(true), "mall", badges),
      tms: addDefog(getTmsOnSale(generatedPlan.tmStock, badges, 2), badges),
      evolutionItems: rollEvolutionItems(EVOLUTION_ITEM_CHANCES.mall),
      powerItems: rollPowerItems("mall"),
      hasReminder: true,
    };
  }

  const shop: TownShop = {
    isMall: false,
    special: null,
    heldItems: hasTownUpgrade(system, "held-item-shop")
      ? rollStock(stockPicker, getHeldItemStock(hasTownUpgrade(system, "advanced-stock")), "mart", badges)
      : [],
    tms: hasTownUpgrade(system, "tm-shop") ? addDefog(getTmsOnSale(generatedPlan.tmStock, badges), badges) : [],
    evolutionItems: rollEvolutionItems(
      EVOLUTION_ITEM_CHANCES[hasTownUpgrade(system, "evolution-shop") ? "upgraded" : "mart"],
    ),
    powerItems: rollPowerItems("mart"),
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
    shop.tms = addDefog(picker.pickUnique(getTmsOnSale(generatedPlan.tmStock, badges), SPECIAL_TMS), badges);
  }
  return shop;
}
