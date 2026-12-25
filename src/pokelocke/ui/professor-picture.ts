/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";

/** Professor Sean looks like a scientist, but with skin of his own. The scientists on the road keep theirs. */
export const PROFESSOR_SPRITE = "pokelocke_professor";
export const PROFESSOR_BASE = "scientist_m";

type Color = readonly [red: number, green: number, blue: number];

/** Every skin color of the scientist, from light to dark, and what it becomes. */
const SKIN: readonly (readonly [from: Color, to: Color])[] = [
  [
    [255, 214, 189],
    [148, 94, 62],
  ],
  [
    [222, 165, 123],
    [122, 74, 48],
  ],
  [
    [189, 123, 99],
    [96, 56, 40],
  ],
  [
    [123, 74, 90],
    [64, 34, 34],
  ],
];

/** Change the skin in the pixels of a picture, and nothing else. */
export function paintSkin(pixels: Uint8ClampedArray): void {
  for (let index = 0; index < pixels.length; index += 4) {
    const match = SKIN.find(([from]) => from.every((value, channel) => pixels[index + channel] === value));
    if (match && pixels[index + 3] > 0) {
      pixels.set(match[1], index);
    }
  }
}

/** Make the picture of the professor. The one of the scientist has to be loaded. */
export function createProfessorPicture(): void {
  const { textures } = globalScene;
  if (textures.exists(PROFESSOR_SPRITE)) {
    return;
  }
  const base = textures.get(PROFESSOR_BASE);
  const image = base.getSourceImage() as HTMLImageElement;
  const texture = textures.createCanvas(PROFESSOR_SPRITE, image.width, image.height)!;
  const context = texture.getContext();
  context.drawImage(image, 0, 0);
  const data = context.getImageData(0, 0, image.width, image.height);
  paintSkin(data.data);
  context.putImageData(data, 0, 0);
  texture.refresh();
  for (const name of base.getFrameNames()) {
    const { cutX, cutY, cutWidth, cutHeight, realWidth, realHeight, x, y } = base.get(name);
    texture.add(name, 0, cutX, cutY, cutWidth, cutHeight)!.setTrim(realWidth, realHeight, x, y, cutWidth, cutHeight);
  }
}
