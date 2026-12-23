/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { TextStyle } from "#enums/text-style";
import { addTextObject } from "#ui/text";

const LABEL_WIDTH = 13;
const HEIGHT = 7;

/** An HP bar as in the party menus of the handheld games, with "HP" at the front. Placed by its top left corner. */
export function createHpBar(x: number, y: number, width: number, ratio: number): Phaser.GameObjects.Container {
  const rectangle = (left: number, top: number, w: number, h: number, color: number) =>
    globalScene.add.rectangle(left, top, w, h, color).setOrigin(0);
  const [light, dark] = ratio > 0.5 ? [0x70f8a8, 0x58d080] : ratio > 0.25 ? [0xf8e038, 0xc8a808] : [0xf85838, 0xa84048];
  const track = width - LABEL_WIDTH - 2;
  const fill = ratio > 0 ? Math.max(Math.round(track * ratio), 1) : 0;
  const label = addTextObject(2, HEIGHT / 2 - 0.5, "HP", TextStyle.MESSAGE, { fontSize: "48px" });
  return globalScene.add.container(x, y, [
    rectangle(0, 1, width, HEIGHT - 2, 0x505860),
    rectangle(1, 0, width - 2, HEIGHT, 0x505860),
    rectangle(LABEL_WIDTH, 1, track + 1, HEIGHT - 2, 0xf8f8f8),
    rectangle(LABEL_WIDTH + 0.5, 2, track, HEIGHT - 4, 0x504860),
    rectangle(LABEL_WIDTH + 0.5, 2, fill, HEIGHT - 4, light),
    rectangle(LABEL_WIDTH + 0.5, 2, fill, 1, dark),
    label.setOrigin(0, 0.5).setColor("#f8b840").setShadow(0, 0),
  ]);
}
