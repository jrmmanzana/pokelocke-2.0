/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getTypeRgb } from "#data/type";
import { PokemonType } from "#enums/pokemon-type";
import { TextStyle } from "#enums/text-style";
import { addTextObject } from "#ui/text";
import { getLocalizedSpriteKey } from "#utils/common";

const CORNER = 5;
const BRACKET = 8;
const EMPTY_COLOR = 0xa8a8b0;
const EMPTY_COLOR_DARK = 0x50547c;
/** Laid over the cream plate on dark screens. */
const DARK_TINT = 0x343a60;

export interface MoveButtonContent {
  name: string;
  type: PokemonType;
  /** For example "10/10". */
  pp: string;
  isOutOfPp?: boolean;
  /** How effective the move is, if that should be shown. */
  hint?: string;
}

/** A move on a cream or dark plate with a rim in the colour of its type. Placed by its top left corner. */
export class MoveButton extends Phaser.GameObjects.Container {
  private readonly corners: Phaser.GameObjects.NineSlice;
  /** The small print. */
  public readonly detail: string = "";

  /** @param content - The move, or `null` for an empty slot */
  constructor(
    x: number,
    y: number,
    public readonly buttonWidth: number,
    public readonly buttonHeight: number,
    content: MoveButtonContent | null,
    private readonly isDark = false,
  ) {
    super(globalScene, x, y);
    const slice = (piece: string, corner = CORNER) =>
      globalScene.add
        .nineslice(0, 0, "pokelocke_skin", piece, buttonWidth, buttonHeight, corner, corner, corner, corner)
        .setOrigin(0);
    const color = content
      ? Phaser.Display.Color.GetColor(...getTypeRgb(content.type))
      : isDark
        ? EMPTY_COLOR_DARK
        : EMPTY_COLOR;
    this.corners = slice("pokelocke_corners", BRACKET).setVisible(false);
    const face = slice("pokelocke_move_face");
    if (isDark) {
      face.setTint(DARK_TINT);
    }
    this.add([slice("pokelocke_move_frame").setTint(color), face]);
    if (!content) {
      this.addText(buttonWidth / 2, buttonHeight / 2, "-", 60).setOrigin(0.5);
      this.add(this.corners);
      return;
    }

    const { name, type, pp, isOutOfPp, hint } = content;
    this.setName(name);
    this.detail = hint ? `${hint}  ${pp}` : pp;
    const label = this.addText(buttonWidth / 2, buttonHeight * 0.35, name, 60).setOrigin(0.5);
    label.setScale(Math.min(label.scaleX, (label.scaleX * (buttonWidth - 14)) / label.displayWidth), label.scaleY);
    const bottom = buttonHeight - 7;
    this.add(
      globalScene.add.image(18, bottom, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase()).setScale(0.6),
    );
    if (hint) {
      this.addText(buttonWidth / 2 - 6, bottom, hint, 48)
        .setOrigin(0.5)
        .setColor("#2060b0");
    }
    const small = this.addText(buttonWidth - 8, bottom, `PP ${pp}`, 48).setOrigin(1, 0.5);
    if (isOutOfPp) {
      small.setColor(this.isDark ? "#f88870" : "#d03828");
    }
    this.add(this.corners);
  }

  public setSelected(isSelected: boolean): this {
    this.corners.setVisible(isSelected);
    return this;
  }

  private addText(x: number, y: number, content: string, size: number): Phaser.GameObjects.Text {
    const text = addTextObject(x, y, content, this.isDark ? TextStyle.MESSAGE : TextStyle.WINDOW_ALT, {
      fontSize: `${size}px`,
    });
    this.add(text);
    return text;
  }
}
