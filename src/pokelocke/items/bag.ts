/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import type { PokelockeBagEntry, PokelockeHeldItemSlot, PokelockeSessionData } from "#pokelocke/run/run-state";

export type PokelockeBagItemResult =
  | {
      success: true;
      itemId: string;
      quantity: number;
    }
  | {
      success: false;
      reason: "unknown-item" | "invalid-quantity" | "insufficient-quantity";
    };

export type PokelockeEquipHeldItemResult =
  | {
      success: true;
      equipped: PokelockeHeldItemSlot;
      returnedItemId?: string;
    }
  | {
      success: false;
      reason: "unknown-item" | "not-held-item" | "not-in-bag";
    };

export type PokelockeUnequipHeldItemResult =
  | {
      success: true;
      itemId: string;
    }
  | {
      success: false;
      reason: "empty-slot";
    };

/**
 * The run as the friend sees it, in a run for two: with their own bag in place of the other player's.
 * Everything else is the same, so whatever takes something out of a bag or puts it there works for them too.
 */
export function asPartner(session: PokelockeSessionData): PokelockeSessionData {
  const { coop } = session;
  if (!coop) {
    return session;
  }
  coop.partnerBag ??= [];
  return new Proxy(session, {
    get: (target, key) => (key === "bag" ? coop.partnerBag : Reflect.get(target, key)),
  });
}

/** The run as whoever a Pokemon belongs to sees it. */
export function asOwnerOf(session: PokelockeSessionData, pokemonId: number): PokelockeSessionData {
  return session.coop?.partnerIds.includes(pokemonId) ? asPartner(session) : session;
}

/** Everything in the bags of one or two players, and what they have not shared out yet. */
export function getAllBagItems({ bag, coop }: PokelockeSessionData): PokelockeBagEntry[] {
  return [...bag, ...(coop?.partnerBag ?? []), ...(coop?.loot ?? [])];
}

export function countInAllBags(session: PokelockeSessionData, itemId: string): number {
  return getAllBagItems(session)
    .filter(entry => entry.itemId === itemId)
    .reduce((total, { quantity }) => total + quantity, 0);
}

/** Give up something that both are asked for. The friend helps out with what the other player does not have. */
export function giveUpTogether(session: PokelockeSessionData, itemId: string, quantity: number): boolean {
  const own = Math.min(getPokelockeBagQuantity(session, itemId), quantity);
  const partners = quantity - own;
  if (partners > 0 && !(session.coop && removePokelockeBagItem(asPartner(session), itemId, partners).success)) {
    return false;
  }
  return own === 0 || removePokelockeBagItem(session, itemId, own).success;
}

/** Hand something to the other player. */
export function handOver(session: PokelockeSessionData, by: "own" | "partner", itemId: string): boolean {
  const [from, to] = by === "own" ? [session, asPartner(session)] : [asPartner(session), session];
  return (
    !!session.coop && removePokelockeBagItem(from, itemId, 1).success && addPokelockeBagItem(to, itemId, 1).success
  );
}

export function getPokelockeBagQuantity(session: PokelockeSessionData, itemId: string): number {
  return getBagEntry(session, itemId)?.quantity ?? 0;
}

export function addPokelockeBagItem(
  session: PokelockeSessionData,
  itemId: string,
  quantity: number,
): PokelockeBagItemResult {
  if (!getPokelockeItemDefinition(itemId)) {
    return { success: false, reason: "unknown-item" };
  }

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { success: false, reason: "invalid-quantity" };
  }

  const entry = getBagEntry(session, itemId);
  if (entry) {
    entry.quantity += quantity;
  } else {
    session.bag.push({ itemId, quantity });
  }

  return { success: true, itemId, quantity };
}

export function removePokelockeBagItem(
  session: PokelockeSessionData,
  itemId: string,
  quantity: number,
): PokelockeBagItemResult {
  if (!getPokelockeItemDefinition(itemId)) {
    return { success: false, reason: "unknown-item" };
  }

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { success: false, reason: "invalid-quantity" };
  }

  const entry = getBagEntry(session, itemId);
  if (!entry || entry.quantity < quantity) {
    return { success: false, reason: "insufficient-quantity" };
  }

  entry.quantity -= quantity;
  if (entry.quantity === 0) {
    session.bag.splice(session.bag.indexOf(entry), 1);
  }

  return { success: true, itemId, quantity };
}

export function equipPokelockeHeldItem(
  session: PokelockeSessionData,
  pokemonId: number,
  itemId: string,
): PokelockeEquipHeldItemResult {
  const item = getPokelockeItemDefinition(itemId);
  if (!item) {
    return { success: false, reason: "unknown-item" };
  }

  if (item.category !== "heldItem") {
    return { success: false, reason: "not-held-item" };
  }

  if (getPokelockeBagQuantity(session, itemId) <= 0) {
    return { success: false, reason: "not-in-bag" };
  }

  removePokelockeBagItem(session, itemId, 1);

  const existingSlot = getPokelockeHeldItemSlot(session, pokemonId);
  if (!existingSlot) {
    const equipped = { pokemonId, itemId };
    session.heldItemSlots.push(equipped);
    return { success: true, equipped };
  }

  const returnedItemId = existingSlot.itemId;
  existingSlot.itemId = itemId;
  addPokelockeBagItem(asOwnerOf(session, pokemonId), returnedItemId, 1);

  return { success: true, equipped: existingSlot, returnedItemId };
}

export function unequipPokelockeHeldItem(
  session: PokelockeSessionData,
  pokemonId: number,
): PokelockeUnequipHeldItemResult {
  const existingSlot = getPokelockeHeldItemSlot(session, pokemonId);
  if (!existingSlot) {
    return { success: false, reason: "empty-slot" };
  }

  session.heldItemSlots.splice(session.heldItemSlots.indexOf(existingSlot), 1);
  addPokelockeBagItem(asOwnerOf(session, pokemonId), existingSlot.itemId, 1);

  return { success: true, itemId: existingSlot.itemId };
}

export function getPokelockeHeldItemSlot(
  session: PokelockeSessionData,
  pokemonId: number,
): PokelockeHeldItemSlot | null {
  return session.heldItemSlots.find(slot => slot.pokemonId === pokemonId) ?? null;
}

function getBagEntry(session: PokelockeSessionData, itemId: string): PokelockeBagEntry | null {
  return session.bag.find(entry => entry.itemId === itemId) ?? null;
}
