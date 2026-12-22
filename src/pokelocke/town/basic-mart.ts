import { addPokelockeBagItem } from "#pokelocke/items/bag";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

export interface BasicMartItem {
  id: string;
  label: string;
  price: number;
  itemId: string;
  quantity: number;
}

export interface BasicMartPurchaseState {
  money: number;
  session: PokelockeSessionData;
}

export type BasicMartPurchaseResult =
  | {
      success: true;
      item: BasicMartItem;
      newMoney: number;
      addedQuantity: number;
    }
  | {
      success: false;
      reason: "insufficient-funds" | "unknown-item";
    };

export const BASIC_MART_CATALOG: Record<string, BasicMartItem> = {
  "poke-ball": {
    id: "poke-ball",
    label: "Poke Ball x5",
    price: 200,
    itemId: "poke-ball",
    quantity: 5,
  },
};

export function getBasicMartItems(inventory: string[]): BasicMartItem[] {
  return inventory.map(itemId => BASIC_MART_CATALOG[itemId]).filter(item => item !== undefined);
}

export function buyBasicMartItem(
  state: BasicMartPurchaseState,
  inventory: string[],
  itemId: string,
): BasicMartPurchaseResult {
  const item = getBasicMartItems(inventory).find(candidate => candidate.id === itemId);

  if (!item) {
    return { success: false, reason: "unknown-item" };
  }

  if (state.money < item.price) {
    return { success: false, reason: "insufficient-funds" };
  }

  addPokelockeBagItem(state.session, item.itemId, item.quantity);
  state.money -= item.price;

  return {
    success: true,
    item,
    newMoney: state.money,
    addedQuantity: item.quantity,
  };
}

export function getBasicMartPurchaseMessage(result: BasicMartPurchaseResult): string {
  if (!result.success) {
    switch (result.reason) {
      case "insufficient-funds":
        return "You do not have enough money.";
      case "unknown-item":
        return "That item is not stocked right now.";
    }
  }

  return `Bought ${result.item.label}.`;
}
