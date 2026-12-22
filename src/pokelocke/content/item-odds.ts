/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SeededPicker } from "#pokelocke/run/seeded-picker";

/** How hard an item is to come by, whether it is bought or won. */
export type ItemRarity = "common" | "uncommon" | "rare" | "epic";

export type ItemSource = "trainer" | "boss" | "mart" | "mall";

type Odds = Readonly<Record<ItemRarity, number>>;

const RARITIES: Readonly<Record<Exclude<ItemRarity, "common">, readonly string[]>> = {
  uncommon: [
    ...["muscle-band", "wise-glasses", "expert-belt", "weakness-policy", "focus-sash", "focus-band"],
    ...["scope-lens", "kings-rock", "shell-bell", "eviolite", "black-sludge", "flame-orb", "toxic-orb"],
  ],
  rare: ["leftovers", "rocky-helmet", "assault-vest", "life-orb", "choice-band", "choice-specs", "choice-scarf"],
  epic: ["ability-capsule"],
};

function odds(common: number, uncommon: number, rare: number, epic: number): Odds {
  return { common, uncommon, rare, epic };
}

/**
 * Odds in percent by run stage: badges 0-1, 2-3, 4-5 and 6+.
 * Prizes roll once for a rarity, so theirs add up to 100. Shops roll for every item on its own.
 */
const ODDS: Readonly<Record<ItemSource, readonly Odds[]>> = {
  trainer: [odds(85, 15, 0, 0), odds(66, 31, 3, 0), odds(47, 40, 12, 1), odds(32, 42, 23, 3)],
  boss: [odds(20, 80, 0, 0), odds(0, 80, 19, 1), odds(0, 52, 44, 4), odds(0, 30, 62, 8)],
  mart: [odds(60, 20, 0, 0), odds(65, 35, 5, 0), odds(70, 45, 15, 3), odds(75, 55, 25, 6)],
  mall: [odds(100, 60, 20, 0), odds(100, 75, 40, 10), odds(100, 85, 55, 20), odds(100, 90, 65, 25)],
};

export function getItemRarity(itemId: string): ItemRarity {
  return RARITIES.epic.includes(itemId)
    ? "epic"
    : RARITIES.rare.includes(itemId)
      ? "rare"
      : RARITIES.uncommon.includes(itemId)
        ? "uncommon"
        : "common";
}

export function getItemOdds(source: ItemSource, badges: number): Odds {
  return ODDS[source][Math.min(Math.floor(badges / 2), 3)];
}

/** Pick one of the items: first a rarity by its odds, then any item of that rarity. */
export function rollItem(
  picker: SeededPicker,
  items: readonly string[],
  source: ItemSource,
  badges: number,
): string | null {
  const chances = getItemOdds(source, badges);
  const rarities = (Object.keys(chances) as ItemRarity[]).filter(
    rarity => chances[rarity] > 0 && items.some(itemId => getItemRarity(itemId) === rarity),
  );
  let roll = picker.nextInt(rarities.reduce((total, rarity) => total + chances[rarity], 0));
  const rarity = rarities.find(candidate => {
    roll -= chances[candidate];
    return roll < 0;
  });
  return rarity ? picker.pick(items.filter(itemId => getItemRarity(itemId) === rarity)) : null;
}

/** The items that a shop has today. */
export function rollStock(
  picker: SeededPicker,
  items: readonly string[],
  source: ItemSource,
  badges: number,
): string[] {
  const chances = getItemOdds(source, badges);
  return items.filter(itemId => picker.nextInt(100) < chances[getItemRarity(itemId)]);
}
