/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BerryType } from "#enums/berry-type";
import { PokemonType } from "#enums/pokemon-type";
import { StatusEffect } from "#enums/status-effect";
import type { ModifierTypeKeys } from "#modifiers/modifier-type";

export type PokelockeItemCategory = "pokeball" | "medicine" | "heldItem";

export interface PokelockeMedicineEffect {
  /** HP restored; `"full"` restores everything. */
  heal?: number | "full";
  /** The conditions it cures. */
  cures?: readonly StatusEffect[];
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

const PINCH_BERRIES: readonly [id: string, label: string, type: BerryType, description: string][] = [
  ["leppa-berry", "Leppa Berry", BerryType.LEPPA, "Restores PP once when a move runs out."],
  ["enigma-berry", "Enigma Berry", BerryType.ENIGMA, "Heals once after a super-effective hit."],
  ["liechi-berry", "Liechi Berry", BerryType.LIECHI, "Raises Attack once when HP is low."],
  ["ganlon-berry", "Ganlon Berry", BerryType.GANLON, "Raises Defense once when HP is low."],
  ["petaya-berry", "Petaya Berry", BerryType.PETAYA, "Raises Sp. Atk once when HP is low."],
  ["apicot-berry", "Apicot Berry", BerryType.APICOT, "Raises Sp. Def once when HP is low."],
  ["salac-berry", "Salac Berry", BerryType.SALAC, "Raises Speed once when HP is low."],
  ["lansat-berry", "Lansat Berry", BerryType.LANSAT, "Raises the critical-hit rate once when HP is low."],
];

const POISONED = [StatusEffect.POISON, StatusEffect.TOXIC];
const ANY_STATUS = [...POISONED, StatusEffect.PARALYSIS, StatusEffect.SLEEP, StatusEffect.FREEZE, StatusEffect.BURN];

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
  item("antidote", "Antidote", "medicine", 50, "Cures poisoning.", { medicine: { cures: POISONED } }),
  item("paralyze-heal", "Paralyze Heal", "medicine", 50, "Cures paralysis.", {
    medicine: { cures: [StatusEffect.PARALYSIS] },
  }),
  item("awakening", "Awakening", "medicine", 50, "Wakes up a sleeping Pokemon.", {
    medicine: { cures: [StatusEffect.SLEEP] },
  }),
  item("burn-heal", "Burn Heal", "medicine", 50, "Cures a burn.", { medicine: { cures: [StatusEffect.BURN] } }),
  item("ice-heal", "Ice Heal", "medicine", 50, "Thaws a frozen Pokemon.", {
    medicine: { cures: [StatusEffect.FREEZE] },
  }),
  item("full-heal", "Full Heal", "medicine", 200, "Cures any status condition.", { medicine: { cures: ANY_STATUS } }),
  item("full-restore", "Full Restore", "medicine", 1500, "Restores all HP and cures any status condition.", {
    medicine: { heal: "full", cures: ANY_STATUS },
  }),
  item("elixir", "Elixir", "medicine", 600, "Restores the PP of every move.", { medicine: { restoresPp: true } }),

  item("sitrus-berry", "Sitrus Berry", "heldItem", 400, "Heals once when HP is low.", {
    modifierTypeKey: "BERRY",
    modifierArg: BerryType.SITRUS,
  }),
  item("lum-berry", "Lum Berry", "heldItem", 500, "Cures one status condition.", {
    modifierTypeKey: "BERRY",
    modifierArg: BerryType.LUM,
  }),
  ...PINCH_BERRIES.map(([id, label, type, description]) =>
    item(id, label, "heldItem", 600, description, { modifierTypeKey: "BERRY", modifierArg: type }),
  ),
  item("white-herb", "White Herb", "heldItem", 600, "Undoes lowered stats once.", { modifierTypeKey: "WHITE_HERB" }),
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
  item("kings-rock", "King's Rock", "heldItem", 1800, "Attacks may make the target flinch.", {
    modifierTypeKey: "KINGS_ROCK",
  }),
  item("mystical-rock", "Mystical Rock", "heldItem", 1200, "Weather and terrain set by the holder last longer.", {
    modifierTypeKey: "MYSTICAL_ROCK",
  }),
  item("multi-lens", "Multi Lens", "heldItem", 4000, "Attacks strike an extra time, with less power per hit.", {
    modifierTypeKey: "MULTI_LENS",
  }),
  item("flame-orb", "Flame Orb", "heldItem", 1500, "Burns the holder.", { modifierTypeKey: "FLAME_ORB" }),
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
