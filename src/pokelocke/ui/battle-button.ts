/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { TextStyle } from "#enums/text-style";
import { addTextObject } from "#ui/text";

const CORNER = 5;
const SHADOW = "#20243c";

/** Darken a colour until white text is easy to read on it. */
export function getButtonColor([red, green, blue]: readonly number[]): number {
  const brightness = (red * 0.3 + green * 0.59 + blue * 0.11) / 255;
  const factor = Math.min(1, 0.52 / brightness);
  return Phaser.Display.Color.GetColor(red * factor, green * factor, blue * factor);
}

/** A coloured button of the battle menus, placed by its top left corner. It gets a white ring under the cursor. */
export class BattleButton extends Phaser.GameObjects.Container {
  private readonly face: Phaser.GameObjects.NineSlice;
  private readonly ring: Phaser.GameObjects.NineSlice;
  private readonly label: Phaser.GameObjects.Text;
  /** The small print, if there is any. */
  public detail = "";

  constructor(
    x: number,
    y: number,
    public readonly buttonWidth: number,
    public readonly buttonHeight: number,
    label: string,
    color: number,
  ) {
    super(globalScene, x, y);
    const slice = (piece: string) =>
      globalScene.add
        .nineslice(0, 0, "pokelocke_skin", piece, buttonWidth, buttonHeight, CORNER, CORNER, CORNER, CORNER)
        .setOrigin(0);
    this.face = slice("pokelocke_button").setTint(color);
    this.ring = slice("pokelocke_button_ring").setVisible(false);
    this.label = this.addText(buttonWidth / 2, label, 68).setOrigin(0.5);
    this.add([this.face, this.ring]);
    this.bringToTop(this.label);
  }

  /** Put a picture on the left, with the label next to it. */
  public addIcon(texture: string, frame: string, scale: number): this {
    this.add(globalScene.add.image(9, this.buttonHeight / 2 - 0.5, texture, frame).setScale(scale));
    this.label.setOrigin(0, 0.5).setX(17);
    return this;
  }

  public alignLeft(): this {
    this.label.setOrigin(0, 0.5).setX(6);
    return this;
  }

  /** Small print at the right end. */
  public addDetail(text: string, color?: string): this {
    this.detail = text;
    const detail = this.addText(this.buttonWidth - 5, text, 48).setOrigin(1, 0.5);
    if (color) {
      detail.setColor(color);
    }
    // Long names make room for it.
    const room = this.buttonWidth - 14 - detail.displayWidth;
    if (this.label.displayWidth > room) {
      this.label.setScale((this.label.scaleX * room) / this.label.displayWidth, this.label.scaleY);
    }
    return this;
  }

  public setColor(color: number): this {
    this.face.setTint(color);
    return this;
  }

  public setSelected(isSelected: boolean): this {
    this.ring.setVisible(isSelected);
    this.face.setAlpha(isSelected ? 1 : 0.85);
    return this;
  }

  private addText(x: number, content: string, size: number): Phaser.GameObjects.Text {
    const text = addTextObject(x, this.buttonHeight / 2 - 0.5, content, TextStyle.MESSAGE, { fontSize: `${size}px` });
    text.setShadowColor(SHADOW);
    this.add(text);
    return text;
  }
}
