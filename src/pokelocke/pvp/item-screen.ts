/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Button } from "#enums/buttons";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import type { Hotspot } from "#ui/utils/hotspots";

interface Item {
  x: number;
  y: number;
  width: number;
  height: number;
  action: () => void;
}

/** A screen that is made of things to click. The arrow keys go to the closest one in their direction. */
export abstract class ItemScreen extends PokelockeScreen<void> {
  /** Everything that can be clicked, in the order in which it was drawn. */
  protected items: Item[] = [];
  protected cursor = 0;

  /** Go back one step. */
  protected abstract cancel(): void;

  public getHotspots(): Hotspot[] {
    return this.items.map(({ x, y, width, height, action }, index) => ({
      x,
      y,
      width,
      height,
      selected: index === this.cursor,
      select: () => {
        this.cursor = index;
        this.refresh();
      },
      confirm: action,
    }));
  }

  protected press(button: Button): boolean {
    switch (button) {
      case Button.ACTION:
      case Button.SUBMIT:
        this.items[this.cursor]?.action();
        return this.items.length > 0;
      case Button.CANCEL:
      case Button.MENU:
        this.cancel();
        return true;
      case Button.LEFT:
        return this.moveCursor(-1, 0);
      case Button.RIGHT:
        return this.moveCursor(1, 0);
      case Button.UP:
        return this.moveCursor(0, -1);
      case Button.DOWN:
        return this.moveCursor(0, 1);
      default:
        return false;
    }
  }

  /** Go to the closest item in this direction. */
  private moveCursor(dx: number, dy: number): boolean {
    const from = this.items[this.cursor];
    if (!from) {
      return false;
    }
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    this.items.forEach((item, index) => {
      const x = item.x + item.width / 2 - from.x - from.width / 2;
      const y = item.y + item.height / 2 - from.y - from.height / 2;
      const ahead = x * dx + y * dy;
      const aside = Math.abs(x * dy) + Math.abs(y * dx);
      if (ahead > 4 && ahead + aside * 3 < bestDistance) {
        best = index;
        bestDistance = ahead + aside * 3;
      }
    });
    if (best === -1) {
      return false;
    }
    this.cursor = best;
    this.refresh();
    return true;
  }

  /** Whether the cursor is on whatever is drawn next. */
  protected get isNextSelected(): boolean {
    return this.cursor === this.items.length;
  }

  protected addButton(x: number, y: number, width: number, label: string, action: () => void): void {
    this.button(x, y, width, label, this.cursor === this.items.length);
    this.items.push({ x, y, width, height: 14, action });
  }
}
