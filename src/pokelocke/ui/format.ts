/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { PlayerPokemon } from "#field/pokemon";
import type { PokemonData } from "#system/pokemon-data";
import { formatMoney } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";

export function describePokemon(pokemon: PlayerPokemon): string {
  return `${pokemon.getNameToRender()} Lv. ${pokemon.level}`;
}

export function formatPrice(amount: number): string {
  return i18next.t("battleScene:moneyOwned", { formattedMoney: formatMoney(globalScene.moneyFormat, amount) });
}

/** Name of a saved Pokemon. Nicknames are stored base64-encoded. */
export function getSavedName(data: PokemonData): string {
  if (!data.nickname) {
    return getPokemonSpecies(data.species).getName(data.formIndex);
  }
  try {
    return decodeURIComponent(escape(atob(data.nickname)));
  } catch {
    return data.nickname;
  }
}
