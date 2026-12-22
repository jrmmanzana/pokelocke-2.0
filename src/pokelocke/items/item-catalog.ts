/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ModifierTypeKeys } from "#modifiers/modifier-type";

export type PokelockeItemCategory = "pokeball" | "medicine" | "heldItem" | "keyItem";

export interface PokelockeItemDefinition {
  id: string;
  label: string;
  category: PokelockeItemCategory;
  modifierTypeKey?: ModifierTypeKeys;
}

export const POKELOCKE_ITEM_CATALOG: Record<string, PokelockeItemDefinition> = {
  "poke-ball": {
    id: "poke-ball",
    label: "Poke Ball",
    category: "pokeball",
    modifierTypeKey: "POKEBALL",
  },
  "great-ball": {
    id: "great-ball",
    label: "Great Ball",
    category: "pokeball",
    modifierTypeKey: "GREAT_BALL",
  },
  "ultra-ball": {
    id: "ultra-ball",
    label: "Ultra Ball",
    category: "pokeball",
    modifierTypeKey: "ULTRA_BALL",
  },
  "rogue-ball": {
    id: "rogue-ball",
    label: "Rogue Ball",
    category: "pokeball",
    modifierTypeKey: "ROGUE_BALL",
  },
  "master-ball": {
    id: "master-ball",
    label: "Master Ball",
    category: "pokeball",
    modifierTypeKey: "MASTER_BALL",
  },
  potion: {
    id: "potion",
    label: "Potion",
    category: "medicine",
    modifierTypeKey: "POTION",
  },
  leftovers: {
    id: "leftovers",
    label: "Leftovers",
    category: "heldItem",
    modifierTypeKey: "LEFTOVERS",
  },
  "scope-lens": {
    id: "scope-lens",
    label: "Scope Lens",
    category: "heldItem",
    modifierTypeKey: "SCOPE_LENS",
  },
  "wide-lens": {
    id: "wide-lens",
    label: "Wide Lens",
    category: "heldItem",
    modifierTypeKey: "WIDE_LENS",
  },
  eviolite: {
    id: "eviolite",
    label: "Eviolite",
    category: "heldItem",
    modifierTypeKey: "EVIOLITE",
  },
  "focus-band": {
    id: "focus-band",
    label: "Focus Band",
    category: "heldItem",
    modifierTypeKey: "FOCUS_BAND",
  },
  "quick-claw": {
    id: "quick-claw",
    label: "Quick Claw",
    category: "heldItem",
    modifierTypeKey: "QUICK_CLAW",
  },
  "shell-bell": {
    id: "shell-bell",
    label: "Shell Bell",
    category: "heldItem",
    modifierTypeKey: "SHELL_BELL",
  },
  "toxic-orb": {
    id: "toxic-orb",
    label: "Toxic Orb",
    category: "heldItem",
    modifierTypeKey: "TOXIC_ORB",
  },
};

export function getPokelockeItemDefinition(itemId: string): PokelockeItemDefinition | null {
  return POKELOCKE_ITEM_CATALOG[itemId] ?? null;
}
