/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import type { MenuOption } from "#pokelocke/ui/menu";
import { createDarkButton } from "#pokelocke/ui/party-card";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";

const WIDTH = 94;
const RIGHT = 318;
const BOTTOM = 178;
const SPACING = 16;
const MAX_ROWS = 10;

/** Where the menu starts, for whatever is to its left. */
export const OPTION_MENU_LEFT = RIGHT - WIDTH;

export interface OptionMenuEntry {
  label: string;
  /** Whether it can't be used at the moment. */
  isDimmed?: boolean;
  /** @returns Whether it worked */
  run: () => boolean;
}

/**
 * What can be done with a Pokemon: a stack of dark buttons in the bottom right corner of a screen.
 * Backing out runs the last entry.
 */
export class OptionMenu {
  private cursor = 0;
  private scroll = 0;

  constructor(
    private readonly entries: readonly OptionMenuEntry[],
    /** Called when the cursor moved. */
    private readonly onMove: () => void,
  ) {}

  private get rows(): number {
    return Math.min(this.entries.length, MAX_ROWS);
  }

  private getArea(row: number) {
    return { x: OPTION_MENU_LEFT, y: BOTTOM - (this.rows - row) * SPACING, width: WIDTH, height: SPACING - 1 };
  }

  public create(): Phaser.GameObjects.Container {
    const { scroll, rows, entries } = this;
    const { x: left, y: top } = this.getArea(0);
    const height = rows * SPACING + 1;
    const backing = globalScene.add.rectangle(left - 2, top - 2, WIDTH + 4, height + 2, 0x101821).setOrigin(0);
    const container = globalScene.add.container(0, 0, backing);
    entries.slice(scroll, scroll + rows).forEach(({ label, isDimmed }, row) => {
      const index = scroll + row;
      const isLast = index === entries.length - 1;
      const button = createDarkButton(this.getArea(row), label, index === this.cursor, isLast);
      container.add(button.setAlpha(isDimmed ? 0.6 : 1));
    });
    const addArrow = (row: number, angle: number) => {
      const { x, y } = this.getArea(row);
      container.add(globalScene.add.image(x - 6, y + 7, "pokelocke_skin", "pokelocke_arrow").setAngle(angle));
    };
    if (scroll > 0) {
      addArrow(0, -90);
    }
    if (scroll + rows < entries.length) {
      addArrow(rows - 1, 90);
    }
    return container;
  }

  private moveTo(index: number): boolean {
    this.cursor = index;
    this.scroll = Phaser.Math.Clamp(this.scroll, Math.max(index - MAX_ROWS + 1, 0), index);
    this.onMove();
    return true;
  }

  public press(button: Button): boolean {
    const { length } = this.entries;
    switch (button) {
      case Button.ACTION:
        return this.entries[this.cursor].run();
      case Button.CANCEL:
        return this.entries[length - 1].run();
      case Button.UP:
        return this.moveTo((this.cursor + length - 1) % length);
      case Button.DOWN:
        return this.moveTo((this.cursor + 1) % length);
      default:
        return false;
    }
  }

  public getHotspots(): Hotspot[] {
    return this.entries.slice(this.scroll, this.scroll + this.rows).map(({ run }, row) => ({
      ...this.getArea(row),
      height: SPACING,
      selected: this.cursor === this.scroll + row,
      select: () => this.moveTo(this.scroll + row),
      confirm: run,
    }));
  }
}

/** The menu on top of whichever screen is open. */
class OptionScreen<T> extends PokelockeScreen<T> {
  private readonly menu: OptionMenu;

  constructor(
    private readonly prompt: string,
    options: readonly MenuOption<T>[],
  ) {
    super("options");
    const entries = options.map(({ label, value }) => ({
      label,
      run: () => {
        this.finish(value);
        return true;
      },
    }));
    this.menu = new OptionMenu(entries, () => this.refresh());
  }

  protected draw(): void {
    const width = OPTION_MENU_LEFT - 2;
    this.add(addWindow(2, 140, width, 38));
    this.text(11, 147, this.prompt, 66).setWordWrapWidth((width - 18) * 6);
    this.add(this.menu.create());
  }

  protected press(button: Button): boolean {
    return this.menu.press(button);
  }

  public getHotspots(): Hotspot[] {
    return this.menu.getHotspots();
  }
}

/**
 * Ask the player to pick an option, without leaving the screen that is open.
 * The cancel button picks the last option, so put "Back" there.
 */
export async function pickOption<T>(prompt: string, options: readonly MenuOption<T>[]): Promise<T> {
  const screen = new OptionScreen(prompt, options);
  const value = await screen.ask();
  screen.close();
  return value;
}
