/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BerryType } from "#enums/berry-type";
import { PokemonType } from "#enums/pokemon-type";
import type { ModifierTypeKeys } from "#modifiers/modifier-type";

export type PokelockeItemCategory = "pokeball" | "medicine" | "heldItem";

export interface PokelockeMedicineEffect {
  /** HP restored; `"full"` restores everything. */
  heal?: number | "full";
  curesStatus?: boolean;
  /** Restore the PP of every move. */
  restoresPp?: boolean;
}

export interface PokelockeItemDefinition {
  id: string;
  label: string;
  category: PokelockeItemCategory;
  price: number;
  description: string;
  /** Engine modifier that gives a held item its battle effect. */
  modifierTypeKey?: ModifierTypeKeys;
  /** Argument for engine modifiers that cover several items, such as berries. */
  modifierArg?: BerryType | PokemonType;
  medicine?: PokelockeMedicineEffect;
}

type ItemDetails = Omit<PokelockeItemDefinition, "id" | "label" | "category" | "price" | "description">;

function item(
  id: string,
  label: string,
  category: PokelockeItemCategory,
  price: number,
  description: string,
  details: ItemDetails = {},
): PokelockeItemDefinition {
  return { id, label, category, price, description, ...details };
}

const TYPE_BOOSTERS: readonly [id: string, label: string, type: PokemonType, typeName: string][] = [
  ["silk-scarf", "Silk Scarf", PokemonType.NORMAL, "Normal"],
  ["black-belt", "Black Belt", PokemonType.FIGHTING, "Fighting"],
  ["sharp-beak", "Sharp Beak", PokemonType.FLYING, "Flying"],
  ["poison-barb", "Poison Barb", PokemonType.POISON, "Poison"],
  ["soft-sand", "Soft Sand", PokemonType.GROUND, "Ground"],
  ["hard-stone", "Hard Stone", PokemonType.ROCK, "Rock"],
  ["silver-powder", "Silver Powder", PokemonType.BUG, "Bug"],
  ["spell-tag", "Spell Tag", PokemonType.GHOST, "Ghost"],
  ["metal-coat", "Metal Coat", PokemonType.STEEL, "Steel"],
  ["charcoal", "Charcoal", PokemonType.FIRE, "Fire"],
  ["mystic-water", "Mystic Water", PokemonType.WATER, "Water"],
  ["miracle-seed", "Miracle Seed", PokemonType.GRASS, "Grass"],
  ["magnet", "Magnet", PokemonType.ELECTRIC, "Electric"],
  ["twisted-spoon", "Twisted Spoon", PokemonType.PSYCHIC, "Psychic"],
  ["never-melt-ice", "Never-Melt Ice", PokemonType.ICE, "Ice"],
  ["dragon-fang", "Dragon Fang", PokemonType.DRAGON, "Dragon"],
  ["black-glasses", "Black Glasses", PokemonType.DARK, "Dark"],
  ["fairy-feather", "Fairy Feather", PokemonType.FAIRY, "Fairy"],
];

const ITEMS: readonly PokelockeItemDefinition[] = [
  item("poke-ball", "Poke Ball", "pokeball", 100, "Catches wild Pokemon."),
  item("great-ball", "Great Ball", "pokeball", 250, "Catches better than a Poke Ball."),
  item("ultra-ball", "Ultra Ball", "pokeball", 500, "Catches better than a Great Ball."),
  item("rogue-ball", "Rogue Ball", "pokeball", 900, "Catches better than an Ultra Ball."),
  item("master-ball", "Master Ball", "pokeball", 20000, "Never fails."),

  item("potion", "Potion", "medicine", 100, "Restores 20 HP between battles.", { medicine: { heal: 20 } }),
  item("super-potion", "Super Potion", "medicine", 300, "Restores 60 HP between battles.", { medicine: { heal: 60 } }),
  item("hyper-potion", "Hyper Potion", "medicine", 700, "Restores 120 HP between battles.", {
    medicine: { heal: 120 },
  }),
  item("max-potion", "Max Potion", "medicine", 1200, "Restores all HP between battles.", {
    medicine: { heal: "full" },
  }),
  item("full-heal", "Full Heal", "medicine", 250, "Cures any status condition.", { medicine: { curesStatus: true } }),
  item("elixir", "Elixir", "medicine", 600, "Restores the PP of every move.", { medicine: { restoresPp: true } }),

  item("sitrus-berry", "Sitrus Berry", "heldItem", 400, "Heals once when HP is low.", {
    modifierTypeKey: "BERRY",
    modifierArg: BerryType.SITRUS,
  }),
  item("lum-berry", "Lum Berry", "heldItem", 500, "Cures one status condition.", {
    modifierTypeKey: "BERRY",
    modifierArg: BerryType.LUM,
  }),
  item("eviolite", "Eviolite", "heldItem", 2500, "Toughens Pokemon that can still evolve.", {
    modifierTypeKey: "EVIOLITE",
  }),
  item("scope-lens", "Scope Lens", "heldItem", 1800, "Raises the critical-hit rate.", {
    modifierTypeKey: "SCOPE_LENS",
  }),
  item("wide-lens", "Wide Lens", "heldItem", 1500, "Raises move accuracy.", { modifierTypeKey: "WIDE_LENS" }),
  item("quick-claw", "Quick Claw", "heldItem", 1800, "Sometimes lets the holder move first.", {
    modifierTypeKey: "QUICK_CLAW",
  }),
  item("focus-band", "Focus Band", "heldItem", 2500, "May endure a knockout hit.", { modifierTypeKey: "FOCUS_BAND" }),
  item("shell-bell", "Shell Bell", "heldItem", 2500, "Heals from damage dealt.", { modifierTypeKey: "SHELL_BELL" }),
  item("leftovers", "Leftovers", "heldItem", 3000, "Restores HP every turn.", { modifierTypeKey: "LEFTOVERS" }),
  item("toxic-orb", "Toxic Orb", "heldItem", 1500, "Badly poisons the holder.", { modifierTypeKey: "TOXIC_ORB" }),
  ...TYPE_BOOSTERS.map(([id, label, type, typeName]) =>
    item(id, label, "heldItem", 1200, `Powers up ${typeName}-type moves.`, {
      modifierTypeKey: "ATTACK_TYPE_BOOSTER",
      modifierArg: type,
    }),
  ),
];

export const POKELOCKE_ITEM_CATALOG: Record<string, PokelockeItemDefinition> = Object.fromEntries(
  ITEMS.map(definition => [definition.id, definition]),
);

export function getPokelockeItemDefinition(itemId: string): PokelockeItemDefinition | null {
  return POKELOCKE_ITEM_CATALOG[itemId] ?? null;
}

export function getPokelockeItemLabel(itemId: string): string {
  return POKELOCKE_ITEM_CATALOG[itemId]?.label ?? itemId;
}

export const TYPE_BOOSTER_ITEM_IDS: readonly string[] = TYPE_BOOSTERS.map(([id]) => id);
