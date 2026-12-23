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
  /** Narrows it down, for an area that is not a rectangle. */
  contains?: (x: number, y: number) => boolean;
  /** Whether the cursor is already here. */
  selected: boolean;
  /** Move the cursor here. */
  select: () => void;
  /** What a click does once the cursor is here, if not the same as the action button. */
  confirm?: () => void;
  /** Whether {@linkcode select} is all there is to it, e.g. for tabs and arrows. Pointing there does nothing. */
  direct?: boolean;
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
export function findHotspot<H extends Pick<Hotspot, "x" | "y" | "width" | "height" | "contains">>(
  hotspots: readonly H[],
  x: number,
  y: number,
): H | null {
  return (
    hotspots.findLast(
      s =>
        x >= s.x
        && x < s.x + s.width
        && y >= s.y
        && y < s.y + s.height
        && (s.contains === undefined || s.contains(x, y)),
    ) ?? null
  );
}
