/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { waitForFade } from "#pokelocke/ui/menu";

const FADE = 300;

/** Fade to a screen, do something there, and fade back. */
export async function withScreen<S extends { close(): void }, R>(
  opening: () => Promise<S>,
  run: (screen: S) => Promise<R>,
): Promise<R> {
  const { ui } = globalScene;
  await waitForFade();
  await ui.fadeOut(FADE);
  const screen = await opening();
  await ui.fadeIn(FADE);
  const result = await run(screen);
  await ui.fadeOut(FADE);
  screen.close();
  await ui.fadeIn(FADE);
  return result;
}
