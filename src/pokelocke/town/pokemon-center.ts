/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { waitForFade } from "#pokelocke/ui/menu";
import { fixedInt } from "#utils/common";

export function healParty(): void {
  for (const pokemon of globalScene.getPlayerParty()) {
    if (pokemon.isFainted()) {
      continue;
    }
    pokemon.hp = pokemon.getMaxHp();
    if (pokemon.status) {
      // Not as a phase: that would only come after the visit, and the game is saved during it.
      pokemon.resetStatus(true, false, false, false);
    }
    for (const move of pokemon.moveset) {
      move.ppUsed = 0;
    }
    void pokemon.updateInfo(true);
  }
  globalScene.arena.playerTerasUsed = 0;
}

/** Fully heal the party. The fallen have already left it by the time the player reaches town. */
export async function visitPokemonCenter(): Promise<void> {
  const { ui } = globalScene;
  await waitForFade();
  await ui.fadeOut(300);
  healParty();

  const song = globalScene.playSoundWithoutBgm("heal");
  if (song) {
    await new Promise<void>(resolve => globalScene.time.delayedCall(fixedInt(song.totalDuration * 1000), resolve));
    song.destroy();
  }
  await ui.fadeIn(300);
}
