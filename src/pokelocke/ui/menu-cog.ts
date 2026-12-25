/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { UiMode } from "#enums/ui-mode";
import { isGuest } from "#pokelocke/pvp/room-status";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { TownScreen } from "#pokelocke/ui/town-screen";
import type { PokelockeScreenUiHandler } from "#ui/pokelocke-screen-ui-handler";

const REFRESH_MS = 100;
const SCREEN_HEIGHT = 180;
/** Fingers are not that exact, so more counts than the picture. */
const TOUCH_MARGIN = 2;

/** `#` is the cog itself and `o` the line around it. */
const PIXELS = [
  "...ooooo...",
  ".ooo###ooo.",
  ".o##o#o##o.",
  "oo#######oo",
  "o###ooo###o",
  "o##oo.oo##o",
  "o###ooo###o",
  "oo#######oo",
  ".o##o#o##o.",
  ".ooo###ooo.",
  "...ooooo...",
];
const SIZE = PIXELS.length;
const COLORS = { idle: 0xe8e8f0, waiting: 0xf8d858, outline: 0x181828 };

/** Where the menu can be opened from, or will be able to in a moment. */
const MODES: readonly UiMode[] = [
  UiMode.MESSAGE,
  UiMode.COMMAND,
  UiMode.FIGHT,
  UiMode.BALL,
  UiMode.TARGET_SELECT,
  UiMode.POKELOCKE_SCREEN,
];

let cog: Phaser.GameObjects.Container | null = null;
let timer = 0;
let isWanted = false;
let shown = "";

/** Start showing a cog that opens the menu, for whoever does not know the key or cannot use it. */
export function showMenuCog(): void {
  if (!timer) {
    timer = window.setInterval(refresh, REFRESH_MS);
  }
  isWanted = false;
}

/** Ask for the menu. In the middle of an attack it cannot open, so it comes as soon as it can. Asking again takes that back. */
export function requestMenu(): void {
  isWanted = !isWanted && !globalScene.uiInputs.openMenu() && getPlace() !== null;
  refresh();
}

/** @returns Whether the click was on the cog */
export function clickMenuCog(x: number, y: number): boolean {
  const place = getPlace();
  if (
    !place
    || x < place.x - TOUCH_MARGIN
    || y < place.y - TOUCH_MARGIN
    || x >= place.x + SIZE + TOUCH_MARGIN
    || y >= place.y + SIZE + TOUCH_MARGIN
  ) {
    return false;
  }
  requestMenu();
  return true;
}

/** The top left corner is free nearly everywhere. Screens that have their own way back there are one click away from one that does not. */
function getPlace(): { x: number; y: number } | null {
  const { ui, pokelocke, currentBattle } = globalScene;
  if (!pokelocke || !currentBattle || isGuest() || !MODES.includes(ui.getMode())) {
    return null;
  }
  const { screen } = ui.handlers[UiMode.POKELOCKE_SCREEN] as PokelockeScreenUiHandler;
  if (!screen?.isShown) {
    return { x: 1, y: 1 };
  }
  if (screen instanceof TownScreen) {
    // Below the header, and next to the switches.
    return { x: 1, y: 22 };
  }
  return screen instanceof EncounterScreen ? { x: 1, y: 1 } : null;
}

function refresh(): void {
  const place = getPlace();
  if (isWanted && (!place || globalScene.uiInputs.openMenu())) {
    isWanted = false;
    refresh();
    return;
  }
  const key = JSON.stringify([place, isWanted]);
  if (key !== shown || (cog && !cog.scene)) {
    shown = key;
    cog?.destroy();
    cog = place ? drawCog(place.x, place.y) : null;
  }
  const { ui } = globalScene;
  // The sign of the room is always on top as well, and never in the same place.
  if (cog && !ui.list.slice(-2).includes(cog)) {
    ui.bringToTop(cog);
  }
}

function drawCog(x: number, y: number): Phaser.GameObjects.Container {
  const { add, ui } = globalScene;
  const container = add.container(x, y - SCREEN_HEIGHT).setName("menu-cog");
  PIXELS.forEach((row, top) => {
    // One piece for all pixels of the same color that are next to each other.
    for (const { 0: run, index } of row.matchAll(/#+|o+/g)) {
      const color = run.startsWith("o") ? COLORS.outline : isWanted ? COLORS.waiting : COLORS.idle;
      container.add(add.rectangle(index, top, run.length, 1, color).setOrigin(0));
    }
  });
  ui.add(container);
  return container;
}
