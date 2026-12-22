/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** A pause this long, in milliseconds, ends a scrolling gesture. */
const GESTURE_GAP = 200;
/** A first movement of at least this many pixels is the click of a wheel, and always counts. */
const NOTCH = 30;
const MAX_STEPS = 3;

/** Turns wheel movement into whole steps, whether it comes in clicks or as the tiny movements of a trackpad. */
export class WheelSteps {
  private total = 0;
  private lastTime = Number.NEGATIVE_INFINITY;

  /**
   * @param delta - Pixels scrolled; positive is down
   * @param stepSize - Pixels for each step
   * @param time - When it happened, in milliseconds
   * @returns How many steps to take; negative is up
   */
  public add(delta: number, stepSize: number, time: number): number {
    const isNewGesture = time - this.lastTime > GESTURE_GAP;
    if (isNewGesture || Math.sign(delta) !== Math.sign(this.total)) {
      this.total = 0;
    }
    this.lastTime = time;
    this.total += delta;

    let steps = Math.trunc(this.total / stepSize);
    if (steps === 0 && isNewGesture && Math.abs(delta) >= NOTCH) {
      this.total = 0;
      return Math.sign(delta);
    }
    this.total -= steps * stepSize;
    steps = Math.max(-MAX_STEPS, Math.min(steps, MAX_STEPS));
    // Avoids -0
    return steps || 0;
  }
}
