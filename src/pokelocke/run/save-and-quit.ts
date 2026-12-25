/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { UiMode } from "#enums/ui-mode";
import { getPvpHost } from "#pokelocke/pvp/current-host";

/**
 * Save the run as it was at the start of the battle or of the visit to town, and go back to the title.
 * @param isPractice - Whether there is nothing to come back to, so that everything starts afresh
 */
export function saveAndQuit(isPractice = false): void {
  // Nothing that waits for the friend may go on in the meantime.
  getPvpHost()?.close();
  void globalScene.ui.setMode(UiMode.LOADING, {
    buttonActions: [],
    fadeOut: () =>
      globalScene.pokelocke
        ? globalScene.gameData
            .saveAll(true, true, true, true)
            .then(() => (isPractice ? window.location.reload() : globalScene.reset(true)))
        : globalScene.reset(true),
  });
}
