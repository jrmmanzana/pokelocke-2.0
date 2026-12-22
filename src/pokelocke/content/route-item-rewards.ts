/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export interface PokelockeRouteItemReward {
  id: string;
  label: string;
  itemId: string;
  quantity: number;
}

const POKELOCKE_MVP_ROUTE_ITEM_REWARD_POOL = [
  {
    label: "Poke Ball x5",
    itemId: "poke-ball",
    quantity: 5,
  },
  {
    label: "Great Ball x5",
    itemId: "great-ball",
    quantity: 5,
  },
  {
    label: "Poke Ball x5",
    itemId: "poke-ball",
    quantity: 5,
  },
  {
    label: "Ultra Ball x5",
    itemId: "ultra-ball",
    quantity: 5,
  },
  {
    label: "Great Ball x5",
    itemId: "great-ball",
    quantity: 5,
  },
  {
    label: "Poke Ball x5",
    itemId: "poke-ball",
    quantity: 5,
  },
  {
    label: "Rogue Ball x5",
    itemId: "rogue-ball",
    quantity: 5,
  },
  {
    label: "Great Ball x5",
    itemId: "great-ball",
    quantity: 5,
  },
] as const satisfies readonly Omit<PokelockeRouteItemReward, "id">[];

export function getPokelockeRouteItemReward(rewardId: string): PokelockeRouteItemReward | null {
  const rewardNumber = Number(rewardId.match(/item-(\d+)$/)?.[1] ?? 0);

  if (!Number.isInteger(rewardNumber) || rewardNumber < 1) {
    return null;
  }

  const reward = POKELOCKE_MVP_ROUTE_ITEM_REWARD_POOL[(rewardNumber - 1) % POKELOCKE_MVP_ROUTE_ITEM_REWARD_POOL.length];
  return {
    id: rewardId,
    ...reward,
  };
}
