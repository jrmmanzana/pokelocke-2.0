/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { tmPoolTiers } from "#balance/tms";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { HAZARD_BADGES } from "#pokelocke/run/playstyles";
import type { PokelockeTmOffer } from "#pokelocke/run/run-state";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";

const TMS_ON_SALE = 8;
/** The shelf is replaced after every gym, from gym 4 to the Elite Four. */
const RESTOCKS = 6;

const PRICES: Partial<Record<ModifierTier, number>> = {
  [ModifierTier.COMMON]: 800,
  [ModifierTier.GREAT]: 1500,
  [ModifierTier.ULTRA]: 3000,
};

/** The answer to hazards, which bosses set from about the time that the TM Shop opens. */
const DEFOG: PokelockeTmOffer = { moveId: MoveId.DEFOG, price: PRICES[ModifierTier.COMMON]! };

/** Put Defog on the shelf if the player may need it by now. */
export function addDefog(tms: PokelockeTmOffer[], badges: number): PokelockeTmOffer[] {
  return tms.length === 0 || badges < HAZARD_BADGES ? tms : [DEFOG, ...tms];
}

export function generateTmStock(picker: SeededPicker): PokelockeTmOffer[] {
  // Common TMs are mostly filler, so they never take up shelf space.
  const candidates = Object.entries(tmPoolTiers).filter(([, tier]) => tier !== ModifierTier.COMMON);
  return picker.pickUnique(candidates, TMS_ON_SALE * RESTOCKS).map(([moveId, tier]) => ({
    moveId: Number(moveId) as MoveId,
    price: PRICES[tier] ?? 1500,
  }));
}

/** @param shelves - How many shelves the shop has; the later ones hold what other shops get after the next gym */
export function getTmsOnSale(stock: readonly PokelockeTmOffer[], badges: number, shelves = 1): PokelockeTmOffer[] {
  const shelf = Math.min(Math.max(badges - 4, 0), RESTOCKS - 1);
  return stock.slice(shelf * TMS_ON_SALE, (shelf + shelves) * TMS_ON_SALE);
}
