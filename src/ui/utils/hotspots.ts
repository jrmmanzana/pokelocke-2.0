/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";

/** An area, in 320x180 screen coordinates, that can be clicked. */
export interface Hotspot {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Whether the cursor is already here, in which case a click confirms. */
  selected: boolean;
  /** Move the cursor here. */
  select: () => void;
  /** What a click on the selected spot does, if not the same as the action button. */
  confirm?: () => void;
}

type Bounded = Phaser.GameObjects.GameObject & { getBounds: () => Phaser.Geom.Rectangle };

/** Screen area covered by a game object, wherever it is nested. */
export function getScreenArea(object: Bounded, padding = 0): Pick<Hotspot, "x" | "y" | "width" | "height"> {
  const scale = globalScene.uiContainer.scale;
  const { x, y, width, height } = object.getBounds();
  return {
    x: x / scale - padding,
    y: y / scale - padding,
    width: width / scale + padding * 2,
    height: height / scale + padding * 2,
  };
}

/** @returns The topmost hotspot under a point; later entries are on top. */
export function findHotspot(hotspots: readonly Hotspot[], x: number, y: number): Hotspot | null {
  return hotspots.findLast(s => x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height) ?? null;
}
