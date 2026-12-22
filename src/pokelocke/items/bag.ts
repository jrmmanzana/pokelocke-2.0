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
  addPokelockeBagItem(session, returnedItemId, 1);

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
  addPokelockeBagItem(session, existingSlot.itemId, 1);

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
