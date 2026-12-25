/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { TextStyle } from "#enums/text-style";
import { addTextObject } from "#ui/text";

const CORNER = 5;
const BRACKET = 8;
const SHADOW = "#20243c";

/** Darken a colour until white text is easy to read on it. */
export function getButtonColor([red, green, blue]: readonly number[]): number {
  const brightness = (red * 0.3 + green * 0.59 + blue * 0.11) / 255;
  const factor = Math.min(1, 0.52 / brightness);
  return Phaser.Display.Color.GetColor(red * factor, green * factor, blue * factor);
}

/** A coloured button of the battle menus, placed by its top left corner. It gets red corners under the cursor. */
export class BattleButton extends Phaser.GameObjects.Container {
  private readonly face: Phaser.GameObjects.NineSlice;
  private readonly corners: Phaser.GameObjects.NineSlice;
  private readonly rim: Phaser.GameObjects.NineSlice;
  private readonly label: Phaser.GameObjects.Text;
  private icon: Phaser.GameObjects.Image | null = null;

  constructor(
    x: number,
    y: number,
    public readonly buttonWidth: number,
    public buttonHeight: number,
    label: string,
    color: number,
  ) {
    super(globalScene, x, y);
    const slice = (piece: string, corner = CORNER) =>
      globalScene.add
        .nineslice(0, 0, "pokelocke_skin", piece, buttonWidth, buttonHeight, corner, corner, corner, corner)
        .setOrigin(0);
    this.face = slice("pokelocke_button").setTint(color);
    this.corners = slice("pokelocke_corners", BRACKET).setVisible(false);
    this.label = this.addText(buttonWidth / 2, label, 68).setOrigin(0.5);
    this.rim = slice("pokelocke_button_rim");
    this.add([this.face, this.rim, this.corners]).bringToTop(this.label).bringToTop(this.corners);
  }

  /** Put a picture on the left, with the label next to it. */
  public addIcon(texture: string, frame: string, scale: number): this {
    this.icon = globalScene.add.image(9, this.buttonHeight / 2 - 0.5, texture, frame).setScale(scale);
    this.add(this.icon);
    this.label.setOrigin(0, 0.5).setX(17);
    return this;
  }

  public resize(height: number): this {
    if (height !== this.buttonHeight) {
      this.buttonHeight = height;
      this.face.setSize(this.buttonWidth, height);
      this.rim.setSize(this.buttonWidth, height);
      // The corners cannot get any smaller than this, so they stick out a little.
      const cornersHeight = Math.max(height, BRACKET * 2);
      this.corners.setSize(this.buttonWidth, cornersHeight).setY((height - cornersHeight) / 2);
      this.label.setY(height / 2 - 0.5);
      this.icon?.setY(height / 2 - 0.5);
    }
    return this;
  }

  public setIconFrame(frame: string): this {
    this.icon?.setFrame(frame);
    return this;
  }

  public setColor(color: number): this {
    this.face.setTint(color);
    return this;
  }

  public setSelected(isSelected: boolean): this {
    this.corners.setVisible(isSelected);
    return this;
  }

  private addText(x: number, content: string, size: number): Phaser.GameObjects.Text {
    const text = addTextObject(x, this.buttonHeight / 2 - 0.5, content, TextStyle.MESSAGE, { fontSize: `${size}px` });
    text.setShadowColor(SHADOW);
    this.add(text);
    return text;
  }
}
