/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { TextStyle } from "#enums/text-style";
import { formatPrice } from "#pokelocke/ui/format";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";

interface QuantityConfig {
  label: string;
  /** Frame in the `items` atlas. */
  icon: string;
  price: number;
  max: number;
  /** What the button to confirm says. */
  action: string;
}

const WINDOW = { x: 90, y: 38, width: 140, height: 92 };
const STEPS = [
  { step: -10, label: "-10", x: 98, y: 72, width: 24 },
  { step: -1, label: "-1", x: 125, y: 72, width: 18 },
  { step: 1, label: "+1", x: 177, y: 72, width: 18 },
  { step: 10, label: "+10", x: 198, y: 72, width: 24 },
] as const;
const CONFIRM = { x: 98, y: 110, width: 60 };
const BACK = { x: 162, y: 110, width: 60 };
const BUTTON_HEIGHT = 14;

/** Asks how many of an item to buy or sell. Resolves with 0 if the player backs out. */
export class QuantityScreen extends PokelockeScreen<number> {
  private quantity = 1;

  constructor(private readonly config: QuantityConfig) {
    super("quantity");
    this.root.add(globalScene.add.rectangle(0, 0, 320, 180, 0x000000, 0.45).setOrigin(0));
    this.root.add(addWindow(WINDOW.x, WINDOW.y, WINDOW.width, WINDOW.height));
  }

  protected draw(): void {
    const { label, icon, price } = this.config;
    this.image(106, 54, "items", icon).setScale(0.6);
    this.text(118, 48, label, 66, TextStyle.SUMMARY_GOLD);
    this.text(160, 79, `${this.quantity}`, 96, TextStyle.MESSAGE).setOrigin(0.5);
    this.text(160, 98, formatPrice(this.quantity * price), 60, TextStyle.MONEY).setOrigin(0.5);
    for (const { x, y, width, label: step } of STEPS) {
      this.button(x, y, width, step, false);
    }
    this.button(CONFIRM.x, CONFIRM.y, CONFIRM.width, this.config.action, true);
    this.button(BACK.x, BACK.y, BACK.width, "Back", false);
  }

  protected press(button: Button): boolean {
    switch (button) {
      case Button.ACTION:
        this.finish(this.quantity);
        return true;
      case Button.CANCEL:
        this.finish(0);
        return true;
      case Button.UP:
        return this.change(1);
      case Button.DOWN:
        return this.change(-1);
      case Button.RIGHT:
        return this.change(10);
      case Button.LEFT:
        return this.change(-10);
      default:
        return false;
    }
  }

  private change(step: number): boolean {
    const quantity = Phaser.Math.Clamp(this.quantity + step, 1, this.config.max);
    if (quantity === this.quantity) {
      return false;
    }
    this.quantity = quantity;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const toHotspot = ({ x, y, width }: { x: number; y: number; width: number }, select: () => void): Hotspot => ({
      x,
      y,
      width,
      height: BUTTON_HEIGHT,
      selected: false,
      direct: true,
      select,
    });
    return [
      ...STEPS.map(area => toHotspot(area, () => this.change(area.step))),
      toHotspot(CONFIRM, () => this.finish(this.quantity)),
      toHotspot(BACK, () => this.finish(0)),
    ];
  }
}
