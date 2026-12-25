/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { PictureView } from "#pokelocke/pvp/protocol";

/** Twice as large as the game's own pixels, which is enough to read everything. */
export const PICTURE = { width: 640, height: 360 };
const THUMBNAIL = { width: 64, height: 36 };
const TICK = { change: 500, detail: 4000 };
const QUALITY = 0.6;
/** Larger ones would not get through the relay. */
const MAX_BYTES = 100_000;
/** How different a color has to be to count, from 0 to 255, and how many points of the thumbnail have to be. */
const DIFFERENCE = { color: 24, points: 12 };

function createCanvas({ width, height }: typeof PICTURE): CanvasRenderingContext2D | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d", { willReadFrequently: true });
}

/** Whether something happened, as opposed to an icon that bounces. */
export function isDifferent(before: Uint8ClampedArray | null, after: Uint8ClampedArray): boolean {
  if (!before) {
    return true;
  }
  let points = 0;
  for (let index = 0; index < after.length; index += 4) {
    const isPoint = [0, 1, 2].some(
      channel => Math.abs(before[index + channel] - after[index + channel]) > DIFFERENCE.color,
    );
    points += isPoint ? 1 : 0;
  }
  return points >= DIFFERENCE.points;
}

/** Takes pictures of what is on screen, but only when there is something new to see. */
export class ScreenCamera {
  private readonly picture = createCanvas(PICTURE);
  private readonly thumbnail = createCanvas(THUMBNAIL);
  private last: Uint8ClampedArray | null = null;
  private lastData = "";
  private takenAt = 0;
  private isBusy = false;

  /** Take the next picture in any case. */
  public forget(): void {
    this.last = null;
    this.lastData = "";
    this.takenAt = 0;
  }

  /** @returns `null` if it looks the same as before, or if it is too soon */
  public async take(): Promise<PictureView | null> {
    const { picture, thumbnail } = this;
    const elapsed = Date.now() - this.takenAt;
    if (this.isBusy || elapsed < TICK.change || !picture || !thumbnail) {
      return null;
    }
    this.isBusy = true;
    try {
      await this.copyScreen(picture);
      thumbnail.drawImage(picture.canvas, 0, 0, THUMBNAIL.width, THUMBNAIL.height);
      const { data } = thumbnail.getImageData(0, 0, THUMBNAIL.width, THUMBNAIL.height);
      if (!isDifferent(this.last, data) && elapsed < TICK.detail) {
        return null;
      }
      this.takenAt = Date.now();
      this.last = data;
      const encoded = await this.encode(picture.canvas);
      if (!encoded || encoded === this.lastData) {
        return null;
      }
      this.lastData = encoded;
      return { data: encoded };
    } finally {
      this.isBusy = false;
    }
  }

  /** What was drawn is only there until the browser has shown it, so it has to be copied right away. */
  private copyScreen(target: CanvasRenderingContext2D): Promise<void> {
    const { game } = globalScene;
    return new Promise(resolve =>
      game.events.once(Phaser.Core.Events.POST_RENDER, () => {
        target.drawImage(game.canvas, 0, 0, PICTURE.width, PICTURE.height);
        resolve();
      }),
    );
  }

  /** Browsers that cannot write WebP make a PNG instead, which is far too large. */
  private async encode(canvas: HTMLCanvasElement): Promise<string | null> {
    for (const [type, quality] of [
      ["image/webp", QUALITY],
      ["image/jpeg", QUALITY],
      ["image/jpeg", QUALITY / 2],
    ] as const) {
      const data = canvas.toDataURL(type, quality);
      if (data.startsWith(`data:${type}`) && data.length < MAX_BYTES) {
        return data;
      }
    }
    return null;
  }
}
