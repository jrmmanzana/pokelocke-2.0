/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { getFinalForm } from "#pokelocke/content/species-pools";
import { TYPE_BOOSTER_ITEM_IDS } from "#pokelocke/items/item-catalog";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";

/** Combined Defense and Sp. Def from which a Pokemon counts as bulky. */
const BULKY = 180;

/**
 * An item that suits the Pokemon, from a list that grows with the player's own options:
 * berries and small boosts first, then sturdier tricks, then the items that decide battles.
 * Choice items are left out, because an opponent stuck on one move is a gift.
 */
export function pickEnemyItem(
  picker: SeededPicker,
  speciesId: SpeciesId,
  badges: number,
  taken: ReadonlySet<string>,
): string {
  const { type1, type2, baseStats } = getFinalForm(speciesId);
  const [, attack, defense, spAttack, spDefense] = baseStats;
  const isBulky = defense + spDefense >= BULKY;
  // The boosters are listed in the order of the type enum.
  const booster = TYPE_BOOSTER_ITEM_IDS[type1];

  const options = ["sitrus-berry", booster];
  if (badges >= 1) {
    options.push("lum-berry", "quick-claw");
  }
  if (badges >= 3) {
    options.push(attack >= spAttack ? "muscle-band" : "wise-glasses", "focus-sash", "weakness-policy");
    options.push(isBulky ? "leftovers" : "expert-belt");
  }
  if (badges >= 5) {
    options.splice(options.indexOf("quick-claw"), 1);
    options.push("life-orb", isBulky ? "rocky-helmet" : "focus-sash", "assault-vest");
    if (type1 === PokemonType.POISON || type2 === PokemonType.POISON) {
      options.push("black-sludge");
    }
  }
  const free = options.filter(itemId => !taken.has(itemId));
  return picker.pick(free.length > 0 ? free : ["sitrus-berry"]);
}
