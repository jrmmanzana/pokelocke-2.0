/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { limitSupplies } from "#pokelocke/content/supply-limits";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";

export interface PokelockeRouteItemReward {
  id: string;
  label: string;
  itemId: string;
  quantity: number;
}

type RewardEntry = readonly [itemId: string, quantity: number];

/** Rewards by run stage: badges 0-1, 2-4 and 5+. */
const REWARD_POOLS: readonly (readonly RewardEntry[])[] = [
  [
    ["poke-ball", 5],
    ["great-ball", 3],
    ["potion", 3],
    ["super-potion", 2],
    ["full-heal", 2],
    ["sitrus-berry", 1],
    ["quick-claw", 1],
    ["eviolite", 1],
  ],
  [
    ["great-ball", 5],
    ["ultra-ball", 3],
    ["super-potion", 3],
    ["hyper-potion", 2],
    ["elixir", 1],
    ["sitrus-berry", 2],
    ["lum-berry", 2],
    ["scope-lens", 1],
    ["shell-bell", 1],
    ["focus-band", 1],
  ],
  [
    ["ultra-ball", 5],
    ["rogue-ball", 3],
    ["hyper-potion", 3],
    ["max-potion", 2],
    ["elixir", 2],
    ["sitrus-berry", 3],
    ["lum-berry", 3],
    ["leftovers", 1],
    ["shell-bell", 1],
    ["focus-band", 1],
  ],
];

function getStage(badges: number): number {
  return badges < 2 ? 0 : badges < 5 ? 1 : 2;
}

export function getRouteItemRewardPoolSize(badges: number): number {
  return REWARD_POOLS[getStage(badges)].length;
}

/**
 * Look up a reward from an id of the form `route-<route number>-item-<pool index>`.
 * @param badges - Badges the player has on that route
 * @param runSeed - Decides whether there is a little less of it
 */
export function getPokelockeRouteItemReward(
  rewardId: string,
  badges: number,
  runSeed: string,
): PokelockeRouteItemReward | null {
  const match = rewardId.match(/^route-\d+-item-(\d+)$/);
  if (!match) {
    return null;
  }

  const entry = REWARD_POOLS[getStage(badges)][Number(match[1]) - 1];
  if (!entry) {
    return null;
  }

  const { itemId, quantity } = limitSupplies(
    { itemId: entry[0], quantity: entry[1] },
    badges,
    `${runSeed}-${rewardId}`,
  );
  const label = getPokelockeItemLabel(itemId);
  return { id: rewardId, label: quantity > 1 ? `${label} x${quantity}` : label, itemId, quantity };
}
