/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { MoveId } from "#enums/move-id";
import type { Pokemon } from "#field/pokemon";
import type { Move } from "#types/move-types";

/** Before this many badges, nothing trades its own life for one of the player's few Pokemon. */
export const FIRST_SACRIFICE_BADGES = 3;

/**
 * Whether an opponent may not have a move in a Nuzlocke, because the player could do nothing about it.
 * One-hit knockouts are never fair. Explosions and curses to the death have to wait until the player has a team.
 */
export function isUnfairMove(pokemon: Pokemon, move: Move): boolean {
  if (!globalScene.gameMode?.isNuzlockeRoguelite || pokemon.isPlayer()) {
    return false;
  }
  if (move.hasAttr("OneHitKOAttr")) {
    return true;
  }
  return (
    (globalScene.pokelocke?.badges ?? 0) < FIRST_SACRIFICE_BADGES
    && (move.hasAttr("SacrificialAttr") || move.hasAttr("DestinyBondAttr") || move.id === MoveId.PERISH_SONG)
  );
}
