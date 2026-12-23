/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { BiomeId } from "#enums/biome-id";
import { PLACES } from "#pokelocke/content/places";
import { drawPieces, getDistances, OCEAN, REGION_AREA, type Region } from "#pokelocke/run/region";

const TEXTURE = "pokelocke_region";
const SCREEN = { width: 320, height: 180 };
const SAND = 0xf6e6b0;
const SHALLOWS = [0x96d6f4, 0x96d6f4, 0x6cb8ea, 0x6cb8ea];
const DEEP_WATER = 0x4c98d8;
const RIPPLE = 0x62ace4;
const INK = 0x221c2e;
const SHADE = 0x283050;
const WHITE = 0xf8f8f8;
const BEACH_WIDTH = 2;
/** How far below the middle of a piece its picture stands. */
const PICTURE_DROP = 7;
const PICTURE_ORIGIN = 22 / 26;
/** Out of reach for now. */
const FAR_SHADE = 0.22;
const FAR_TINT = 0xc8c8d4;
/** The part of the screen that shows the sea. The island goes in the middle of it. */
const SEA = { x: 32, y: 17, width: 288, height: 122 };

const { width: WIDTH, height: HEIGHT } = REGION_AREA;

function mix(a: number, b: number, share: number): number {
  const channel = (shift: number) => {
    const [from, to] = [(a >> shift) & 255, (b >> shift) & 255];
    return Math.round(from + (to - from) * share) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

export interface PlaceSpot {
  biome: BiomeId;
  /** Where the ground of its picture is. */
  x: number;
  y: number;
}

/** The island of a run, drawn pixel by pixel. */
export class RegionMap {
  public readonly spots: readonly PlaceSpot[];
  /** Where the map is on the screen. */
  public readonly area: { x: number; y: number; width: number; height: number };
  /** The place that each pixel belongs to. */
  private readonly owners: (BiomeId | undefined)[];

  constructor(private readonly region: Region) {
    this.owners = Array.from(drawPieces(region), piece => (piece === OCEAN ? undefined : region.pieces[piece].biome));
    this.area = this.center();
    this.spots = this.findSpots();
  }

  /** Move the map so that there is as much sea on one side of the island as on the other. */
  private center() {
    let [left, right, top, bottom] = [WIDTH, 0, HEIGHT, 0];
    this.owners.forEach((biome, index) => {
      if (biome !== undefined) {
        const [column, row] = [index % WIDTH, Math.floor(index / WIDTH)];
        [left, right] = [Math.min(left, column), Math.max(right, column + 1)];
        [top, bottom] = [Math.min(top, row), Math.max(bottom, row + 1)];
      }
    });
    return {
      x: Math.round(SEA.x + (SEA.width - left - right) / 2),
      y: Math.round(SEA.y + (SEA.height - top - bottom) / 2),
      width: WIDTH,
      height: HEIGHT,
    };
  }

  /** Pictures stand in the middle of what a piece turned out to be. */
  private findSpots(): PlaceSpot[] {
    const sums = new Map<BiomeId, { x: number; y: number; size: number }>();
    this.owners.forEach((biome, index) => {
      if (biome === undefined) {
        return;
      }
      const sum = sums.get(biome) ?? { x: 0, y: 0, size: 0 };
      sum.x += index % WIDTH;
      sum.y += Math.floor(index / WIDTH);
      sum.size++;
      sums.set(biome, sum);
    });
    return [...sums]
      .map(([biome, { x, y, size }]) => ({
        biome,
        x: Math.round(this.area.x + x / size),
        y: Math.round(this.area.y + y / size) + PICTURE_DROP,
      }))
      .sort((a, b) => a.y - b.y);
  }

  public getSpot(biome: BiomeId): PlaceSpot {
    return this.spots.find(spot => spot.biome === biome)!;
  }

  public getPlaceAt(x: number, y: number): BiomeId | undefined {
    const [column, row] = [Math.floor(x) - this.area.x, Math.floor(y) - this.area.y];
    return column >= 0 && column < WIDTH && row >= 0 && row < HEIGHT ? this.owners[row * WIDTH + column] : undefined;
  }

  /** Draw the ground. Places out of reach are darker. */
  public paintGround(isInReach: (biome: BiomeId) => boolean): Phaser.GameObjects.Image {
    const { textures } = globalScene;
    if (textures.exists(TEXTURE)) {
      textures.remove(TEXTURE);
    }
    const texture = textures.createCanvas(TEXTURE, SCREEN.width, SCREEN.height)!;
    const image = texture.context.createImageData(SCREEN.width, SCREEN.height);
    const shores = this.measureShores();
    for (let y = 0; y < SCREEN.height; y++) {
      for (let x = 0; x < SCREEN.width; x++) {
        const color = this.getColor(x, y, shores, isInReach);
        image.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], (y * SCREEN.width + x) * 4);
      }
    }
    texture.context.putImageData(image, 0, 0);
    texture.refresh();
    return globalScene.add.image(0, 0, TEXTURE).setOrigin(0);
  }

  public createPictures(isInReach: (biome: BiomeId) => boolean): Phaser.GameObjects.Image[] {
    return this.spots.map(({ biome, x, y }) => {
      const frame = PLACES.findIndex(place => place.biome === biome);
      const picture = globalScene.add.image(x, y, "pokelocke_places", frame).setOrigin(0.5, PICTURE_ORIGIN);
      return isInReach(biome) ? picture : picture.setTint(FAR_TINT);
    });
  }

  private isLand(x: number, y: number): boolean {
    const biome = this.getPlaceAt(x, y);
    return biome !== undefined && !PLACES.find(place => place.biome === biome)!.isWater;
  }

  /** How far each pixel of the screen is from where land and water meet, up to a few pixels. */
  private measureShores(): Uint8Array {
    const land = new Uint8Array(SCREEN.width * SCREEN.height);
    land.forEach((_, index) => {
      land[index] = this.isLand(index % SCREEN.width, Math.floor(index / SCREEN.width)) ? 1 : 0;
    });
    const farthest = SHALLOWS.length + 1;
    const distances = new Uint8Array(land.length).fill(farthest);
    for (let distance = 1; distance < farthest; distance++) {
      land.forEach((kind, index) => {
        if (distances[index] < distance) {
          return;
        }
        const column = index % SCREEN.width;
        const around = [
          column > 0 ? index - 1 : index,
          column < SCREEN.width - 1 ? index + 1 : index,
          index - SCREEN.width,
          index + SCREEN.width,
        ].filter(next => next >= 0 && next < land.length);
        const isNext = around.some(next => (distance === 1 ? land[next] !== kind : distances[next] === distance - 1));
        if (isNext) {
          distances[index] = Math.min(distances[index], distance);
        }
      });
    }
    return distances;
  }

  private getColor(x: number, y: number, shores: Uint8Array, isInReach: (biome: BiomeId) => boolean): number {
    const biome = this.getPlaceAt(x, y);
    const place = PLACES.find(other => other.biome === biome);
    const shore = shores[y * SCREEN.width + x];
    // Always the same speckles for the same pixel
    const speckle = (Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 16) % 100;
    let color: number;
    if (!place || place.isWater) {
      color = SHALLOWS[shore - 1] ?? place?.color ?? DEEP_WATER;
      if (shore > SHALLOWS.length && y % 4 === 0 && (Math.floor(x / 3) + y * 5) % 23 === 0) {
        color = place ? mix(color, WHITE, 0.2) : RIPPLE;
      }
    } else if (shore <= BEACH_WIDTH) {
      color = SAND;
    } else if (this.getPlaceAt(x + 1, y) !== biome || this.getPlaceAt(x, y + 1) !== biome) {
      color = mix(place.color, INK, 0.3);
    } else {
      color = speckle < 6 ? mix(place.color, speckle < 3 ? WHITE : INK, 0.12) : place.color;
    }
    return place && !isInReach(place.biome) ? mix(color, SHADE, FAR_SHADE) : color;
  }

  /** Light up a place: a line along the inside of its border, and a glow over the rest. */
  public highlight(
    graphics: Phaser.GameObjects.Graphics,
    biome: BiomeId,
    { line, width, glow }: { line: number; width: number; glow: number },
  ): void {
    this.owners.forEach((owner, index) => {
      if (owner !== biome) {
        return;
      }
      const x = this.area.x + (index % WIDTH);
      const y = this.area.y + Math.floor(index / WIDTH);
      const isInside = (reach: number) =>
        [-reach, 0, reach].every(dx => [-reach, 0, reach].every(dy => this.getPlaceAt(x + dx, y + dy) === biome));
      if (!isInside(width)) {
        graphics.fillStyle(line, 1).fillRect(x, y, 1, 1);
      } else if (!isInside(width + 1)) {
        // A dark edge keeps the line visible on snow and sand.
        graphics.fillStyle(INK, 0.55).fillRect(x, y, 1, 1);
      } else if (glow > 0) {
        graphics.fillStyle(WHITE, glow).fillRect(x, y, 1, 1);
      }
    });
  }

  public getSteps(from: BiomeId, to: BiomeId): number {
    return getDistances(this.region, from).get(to)!;
  }
}
