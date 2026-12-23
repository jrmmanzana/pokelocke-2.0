/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BerryType } from "#enums/berry-type";
import { FormChangeItem } from "#enums/form-change-item";
import { PokemonType } from "#enums/pokemon-type";
import { StatusEffect } from "#enums/status-effect";
import type { ModifierTypeKeys } from "#modifiers/modifier-type";

export type PokelockeItemCategory = "pokeball" | "medicine" | "heldItem" | "evolution" | "power" | "special";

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
  modifierArg?: BerryType | PokemonType | string;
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
  ["enigma-berry", "Enigma Berry", BerryType.ENIGMA, "Heals a quarter of the HP after a super-effective hit."],
  ["liechi-berry", "Liechi Berry", BerryType.LIECHI, "Raises Attack once when HP is low."],
  ["ganlon-berry", "Ganlon Berry", BerryType.GANLON, "Raises Defense once when HP is low."],
  ["petaya-berry", "Petaya Berry", BerryType.PETAYA, "Raises Sp. Atk once when HP is low."],
  ["apicot-berry", "Apicot Berry", BerryType.APICOT, "Raises Sp. Def once when HP is low."],
  ["salac-berry", "Salac Berry", BerryType.SALAC, "Raises Speed once when HP is low."],
  ["lansat-berry", "Lansat Berry", BerryType.LANSAT, "Raises the critical-hit rate once when HP is low."],
];

/** Items whose effect lives in `held-item-effects.ts`. */
const CLASSIC_ITEMS: readonly [id: string, label: string, price: number, description: string][] = [
  ["muscle-band", "Muscle Band", 1200, "Physical moves deal 10% more damage."],
  ["wise-glasses", "Wise Glasses", 1200, "Special moves deal 10% more damage."],
  ["expert-belt", "Expert Belt", 2000, "Super-effective moves deal 20% more damage."],
  ["weakness-policy", "Weakness Policy", 900, "A super-effective hit sharply raises Attack and Sp. Atk. Works once."],
  ["focus-sash", "Focus Sash", 1200, "Survives a knockout hit from full HP. Works once."],
  ["black-sludge", "Black Sludge", 2500, "Heals Poison types every turn, and hurts everyone else."],
  ["rocky-helmet", "Rocky Helmet", 2800, "Hurts attackers that make contact."],
  ["assault-vest", "Assault Vest", 3500, "Sp. Def rises by 50%, but status moves cannot be used."],
  ["life-orb", "Life Orb", 4000, "Moves deal 30% more damage, but each attack costs 10% of the holder's HP."],
  ["choice-band", "Choice Band", 4000, "Attack rises by 50%, but only the first move used can be repeated."],
  ["choice-specs", "Choice Specs", 4000, "Sp. Atk rises by 50%, but only the first move used can be repeated."],
  ["choice-scarf", "Choice Scarf", 4000, "Speed rises by 50%, but only the first move used can be repeated."],
];

/** Named after the engine's `EvolutionItem`. Who can use them is up to `evolution-items.ts`. */
const EVOLUTION_ITEMS: readonly [id: string, label: string][] = [
  ["linking-cord", "Linking Cord"],
  ["sun-stone", "Sun Stone"],
  ["moon-stone", "Moon Stone"],
  ["leaf-stone", "Leaf Stone"],
  ["fire-stone", "Fire Stone"],
  ["water-stone", "Water Stone"],
  ["thunder-stone", "Thunder Stone"],
  ["ice-stone", "Ice Stone"],
  ["dusk-stone", "Dusk Stone"],
  ["dawn-stone", "Dawn Stone"],
  ["shiny-stone", "Shiny Stone"],
  ["cracked-pot", "Cracked Pot"],
  ["sweet-apple", "Sweet Apple"],
  ["tart-apple", "Tart Apple"],
  ["strawberry-sweet", "Strawberry Sweet"],
  ["unremarkable-teacup", "Unremarkable Teacup"],
  ["upgrade", "Up-Grade"],
  ["dubious-disc", "Dubious Disc"],
  ["dragon-scale", "Dragon Scale"],
  ["prism-scale", "Prism Scale"],
  ["razor-claw", "Razor Claw"],
  ["razor-fang", "Razor Fang"],
  ["oval-stone", "Oval Stone"],
  ["reaper-cloth", "Reaper Cloth"],
  ["electirizer", "Electirizer"],
  ["magmarizer", "Magmarizer"],
  ["protector", "Protector"],
  ["sachet", "Sachet"],
  ["whipped-dream", "Whipped Dream"],
  ["syrupy-apple", "Syrupy Apple"],
  ["chipped-pot", "Chipped Pot"],
  ["galarica-cuff", "Galarica Cuff"],
  ["galarica-wreath", "Galarica Wreath"],
  ["auspicious-armor", "Auspicious Armor"],
  ["malicious-armor", "Malicious Armor"],
  ["masterpiece-teacup", "Masterpiece Teacup"],
  ["sun-flute", "Sun Flute"],
  ["moon-flute", "Moon Flute"],
  ["black-augurite", "Black Augurite"],
  ["peat-block", "Peat Block"],
  ["metal-alloy", "Metal Alloy"],
  ["scroll-of-darkness", "Scroll of Darkness"],
  ["scroll-of-waters", "Scroll of Waters"],
  ["leaders-crest", "Leader's Crest"],
];
const EVOLUTION_ITEM_PRICE = 2000;

const Z_CRYSTAL_NAMES: readonly [type: PokemonType, name: string][] = [
  [PokemonType.NORMAL, "Normalium"],
  [PokemonType.FIGHTING, "Fightinium"],
  [PokemonType.FLYING, "Flyinium"],
  [PokemonType.POISON, "Poisonium"],
  [PokemonType.GROUND, "Groundium"],
  [PokemonType.ROCK, "Rockium"],
  [PokemonType.BUG, "Buginium"],
  [PokemonType.GHOST, "Ghostium"],
  [PokemonType.STEEL, "Steelium"],
  [PokemonType.FIRE, "Firium"],
  [PokemonType.WATER, "Waterium"],
  [PokemonType.GRASS, "Grassium"],
  [PokemonType.ELECTRIC, "Electrium"],
  [PokemonType.PSYCHIC, "Psychium"],
  [PokemonType.ICE, "Icium"],
  [PokemonType.DRAGON, "Dragonium"],
  [PokemonType.DARK, "Darkinium"],
  [PokemonType.FAIRY, "Fairium"],
];

/** The Z-Crystal of every type. What the power items do is up to `power-items.ts`. */
export const Z_CRYSTALS: ReadonlyMap<PokemonType, string> = new Map(
  Z_CRYSTAL_NAMES.map(([type, name]) => [type, `${name.toLowerCase()}-z`]),
);
/** The Tera Shard of every type. */
export const TERA_SHARDS: ReadonlyMap<PokemonType, string> = new Map(
  TYPE_BOOSTERS.map(([, , type, typeName]) => [type, `${typeName.toLowerCase()}-tera-shard`]),
);
export const MAX_MUSHROOMS = "max-mushrooms";
const MEGA_STONE_PRICE = 6000;
const MAX_MUSHROOMS_PRICE = 6000;
const Z_CRYSTAL_PRICE = 3000;
const TERA_SHARD_PRICE = 3000;

/** The engine lists the Mega Stones and the two orbs of Primal Reversion first. */
const MEGA_STONES = Object.values(FormChangeItem)
  .filter(value => typeof value === "number")
  .filter(value => value > FormChangeItem.NONE && value <= FormChangeItem.RED_ORB)
  .map(value => FormChangeItem[value].toLowerCase().split("_"));
const STONES_AND_CRYSTALS: ReadonlySet<string> = new Set([
  ...MEGA_STONES.map(words => words.join("-")),
  ...Z_CRYSTALS.values(),
]);

/** Whether this is a Mega Stone or a Z-Crystal. They are held, but nothing can take them from their holder. */
export function isStoneOrCrystal(itemId: string): boolean {
  return STONES_AND_CRYSTALS.has(itemId);
}
const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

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

  item("ability-capsule", "Ability Capsule", "special", 6000, "Gives a Pokemon its hidden ability. Works once."),

  ...EVOLUTION_ITEMS.map(([id, label]) =>
    item(id, label, "evolution", EVOLUTION_ITEM_PRICE, "Makes certain Pokemon evolve."),
  ),

  ...MEGA_STONES.map(words =>
    item(
      words.join("-"),
      words.map(capitalize).join(" "),
      "heldItem",
      MEGA_STONE_PRICE,
      "Lets its holder Mega Evolve.",
      { modifierTypeKey: "POKELOCKE_HELD_ITEM", modifierArg: words.join("-") },
    ),
  ),
  item(MAX_MUSHROOMS, "Max Mushrooms", "power", MAX_MUSHROOMS_PRICE, "Lets one Pokemon Gigantamax."),
  ...Z_CRYSTAL_NAMES.map(([type, name]) =>
    item(Z_CRYSTALS.get(type)!, `${name} Z`, "heldItem", Z_CRYSTAL_PRICE, "Turns the holder's attacks into Z-Moves.", {
      modifierTypeKey: "POKELOCKE_HELD_ITEM",
      modifierArg: Z_CRYSTALS.get(type)!,
    }),
  ),
  ...TYPE_BOOSTERS.map(([, , type, typeName]) =>
    item(TERA_SHARDS.get(type)!, `${typeName} Tera Shard`, "power", TERA_SHARD_PRICE, "Changes a Tera Type."),
  ),

  item("sitrus-berry", "Sitrus Berry", "heldItem", 400, "Heals a quarter of the HP once, at half HP.", {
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
  item("eviolite", "Eviolite", "heldItem", 2500, "Defense and Sp. Def rise by 50% if the holder can still evolve.", {
    modifierTypeKey: "EVIOLITE",
  }),
  item("scope-lens", "Scope Lens", "heldItem", 1800, "Raises the critical-hit rate.", {
    modifierTypeKey: "SCOPE_LENS",
  }),
  item("wide-lens", "Wide Lens", "heldItem", 1500, "Moves are 10% more accurate.", { modifierTypeKey: "WIDE_LENS" }),
  item("quick-claw", "Quick Claw", "heldItem", 1800, "20% chance to move first.", {
    modifierTypeKey: "QUICK_CLAW",
  }),
  item("focus-band", "Focus Band", "heldItem", 2500, "10% chance to survive a knockout hit.", {
    modifierTypeKey: "FOCUS_BAND",
  }),
  item("shell-bell", "Shell Bell", "heldItem", 2500, "Heals an eighth of the damage dealt.", {
    modifierTypeKey: "SHELL_BELL",
  }),
  item("leftovers", "Leftovers", "heldItem", 3000, "Restores a sixteenth of the HP every turn.", {
    modifierTypeKey: "LEFTOVERS",
  }),
  item("kings-rock", "King's Rock", "heldItem", 1800, "Attacks have a 10% chance to make the target flinch.", {
    modifierTypeKey: "KINGS_ROCK",
  }),
  // These two do not exist in the main series. They are no longer handed out, but older saves may hold them.
  item("mystical-rock", "Mystical Rock", "heldItem", 1200, "Weather and terrain set by the holder last longer.", {
    modifierTypeKey: "MYSTICAL_ROCK",
  }),
  item("multi-lens", "Multi Lens", "heldItem", 4000, "Attacks strike an extra time, with less power per hit.", {
    modifierTypeKey: "MULTI_LENS",
  }),
  item("flame-orb", "Flame Orb", "heldItem", 1500, "Burns the holder.", { modifierTypeKey: "FLAME_ORB" }),
  item("toxic-orb", "Toxic Orb", "heldItem", 1500, "Badly poisons the holder.", { modifierTypeKey: "TOXIC_ORB" }),
  ...CLASSIC_ITEMS.map(([id, label, price, description]) =>
    item(id, label, "heldItem", price, description, { modifierTypeKey: "POKELOCKE_HELD_ITEM", modifierArg: id }),
  ),
  ...TYPE_BOOSTERS.map(([id, label, type, typeName]) =>
    item(id, label, "heldItem", 1200, `${typeName}-type moves deal 20% more damage.`, {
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
