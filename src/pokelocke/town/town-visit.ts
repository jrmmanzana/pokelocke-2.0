/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** `"left"` means other phases, such as an evolution, must run before the player can continue in town. */
export type TownVisitResult = "stay" | "left";
