/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { PokemonType } from "#enums/pokemon-type";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { addTextObject } from "#ui/text";
import { addWindow } from "#ui/ui-theme";
import { fixedInt } from "#utils/common";
import { toCamelCase } from "#utils/strings";
import i18next from "i18next";

/** Tallest list that fits between the top of the screen and the message box. */
const MAX_VISIBLE_OPTIONS = 7;

export interface MenuOption<T> {
  label: string;
  value: T;
  onHover?: () => void;
}

/**
 * Switch to the message box once any screen fade is over.
 * Mode changes requested during a fade can overtake the one that started it, which would then close our menu.
 */
async function openMessageMode(): Promise<void> {
  const { ui } = globalScene;
  while (ui.isTransitioning()) {
    await new Promise<void>(resolve => globalScene.time.delayedCall(fixedInt(20), resolve));
  }
  await ui.setMode(UiMode.MESSAGE);
}

/** Show a message and wait for the player to dismiss it. */
export async function say(text: string): Promise<void> {
  await openMessageMode();
  await globalScene.ui.showTextPromise(text, 0, true);
}

/**
 * Ask the player to pick from a list. The cancel button moves to the last option, so put "Back" there.
 * @returns The value of the chosen option
 */
export async function choose<T>(prompt: string, options: readonly MenuOption<T>[]): Promise<T> {
  const { ui } = globalScene;
  await openMessageMode();
  await new Promise<void>(resolve => ui.showText(prompt, 0, resolve));

  return new Promise<T>(resolve => {
    ui.setMode(UiMode.OPTION_SELECT, {
      options: options.map(option => ({
        label: option.label,
        onHover: option.onHover,
        handler: () => {
          ui.setMode(UiMode.MESSAGE).then(() => resolve(option.value));
          return true;
        },
      })),
      maxOptions: MAX_VISIBLE_OPTIONS,
      supportHover: true,
    });
  });
}

export function confirmChoice(prompt: string, yes = "Yes", no = "No"): Promise<boolean> {
  return choose(prompt, [
    { label: yes, value: true },
    { label: no, value: false },
  ]);
}

/** A small read-only window in the top-left corner of the screen. */
export class InfoPanel {
  private readonly container: Phaser.GameObjects.Container;

  constructor(lines: readonly string[], width = 170) {
    const { ui, scaledCanvas } = globalScene;
    const height = 12 + lines.length * 11;
    this.container = globalScene.add.container(1, -scaledCanvas.height + 1);
    this.container.setName("pokelocke-info-panel");
    this.container.add(addWindow(0, 0, width, height));
    lines.forEach((line, index) => {
      const style = index === 0 ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW;
      this.container.add(addTextObject(8, 5 + index * 11, line, style, { fontSize: "66px" }));
    });
    ui.add(this.container);
  }

  destroy(): void {
    this.container.destroy(true);
  }
}

export function getTypeName(type: PokemonType): string {
  return i18next.t(`pokemonInfo:type.${toCamelCase(PokemonType[type])}`);
}
