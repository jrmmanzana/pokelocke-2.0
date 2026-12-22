/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** Catalog items whose frame in the item atlas has a different name. */
const ITEM_FRAMES: Readonly<Record<string, string>> = {
  "poke-ball": "pb",
  "great-ball": "gb",
  "ultra-ball": "ub",
  "rogue-ball": "rb",
  "master-ball": "mb",
  antidote: "wl_antidote",
  "paralyze-heal": "wl_paralyze_heal",
  awakening: "wl_awakening",
  "burn-heal": "wl_burn_heal",
  "ice-heal": "wl_ice_heal",
};

/** Frame of a catalog item in the `items` atlas. */
export function getItemFrame(itemId: string): string {
  const frame = ITEM_FRAMES[itemId] ?? itemId.replaceAll("-", "_");
  return globalScene.textures.get("items").has(frame) ? frame : "unknown";
}

export interface IconLook {
  female?: boolean;
  formIndex?: number;
  shiny?: boolean;
  variant?: number;
}

/** A 40x30 party icon, centred on its position. */
export function addSpeciesIcon(x: number, y: number, speciesId: SpeciesId, look: IconLook = {}) {
  const { female = false, formIndex = 0, shiny = false, variant = 0 } = look;
  const species = getPokemonSpecies(speciesId);
  const icon = globalScene.add.sprite(x, y, species.getIconAtlasKey(formIndex, shiny, variant));
  const frame = species.getIconId(female, formIndex, shiny, variant);
  if (icon.texture.has(frame)) {
    return icon.setFrame(frame);
  }
  // Some variants have no icon of their own.
  return icon.setTexture(species.getIconAtlasKey(formIndex)).setFrame(species.getIconId(female, formIndex));
}

/** The party icon of a Pokemon, centred on its position. */
export function addPokemonIcon(x: number, y: number, { species, gender, formIndex, shiny, variant }: Pokemon) {
  return addSpeciesIcon(x, y, species.speciesId, { female: gender === 1, formIndex, shiny, variant });
}
