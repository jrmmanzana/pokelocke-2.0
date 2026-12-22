/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** Small deterministic picker, independent of the battle engine's RNG so that plans never shift. */
export class SeededPicker {
  private state: number;

  constructor(seed: string) {
    this.state = hashSeed(seed);
  }

  /** @returns An integer in `[0, max)` */
  nextInt(max: number): number {
    if (max <= 1) {
      return 0;
    }
    this.state |= 0;
    this.state = (this.state + 0x6d2b79f5) | 0;
    let value = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) % max;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.nextInt(items.length)];
  }

  pickUnique<T>(items: readonly T[], count: number): T[] {
    const pool = items.slice();
    const picked: T[] = [];
    while (picked.length < count && pool.length > 0) {
      picked.push(pool.splice(this.nextInt(pool.length), 1)[0]);
    }
    return picked;
  }
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
