/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { UiMode } from "#enums/ui-mode";
import { PlayerPokemon } from "#field/pokemon";
import { getSavedName } from "#pokelocke/ui/format";
import type { PokemonData } from "#system/pokemon-data";

/**
 * Let the player type a new nickname, on top of whatever menu is open.
 * An empty name brings the name of the species back.
 */
export async function renamePokemon(pokemon: PlayerPokemon | PokemonData): Promise<void> {
  const { ui } = globalScene;
  const nickname = await new Promise<string | null>(resolve => {
    void ui.setOverlayMode(
      UiMode.RENAME_POKEMON,
      { buttonActions: [resolve, () => resolve(null)] },
      pokemon instanceof PlayerPokemon ? pokemon : getSavedName(pokemon),
    );
  });
  ui.playSelect();
  await ui.revertMode();
  if (nickname === null) {
    return;
  }
  pokemon.nickname = nickname;
  if (pokemon instanceof PlayerPokemon) {
    void pokemon.updateInfo(true);
  }
}
