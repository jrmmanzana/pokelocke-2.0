/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";

export const POKELOCKE_MVP_GYM_TYPE_POOL = [
  PokemonType.GRASS,
  PokemonType.ELECTRIC,
  PokemonType.FIRE,
  PokemonType.WATER,
  PokemonType.GROUND,
  PokemonType.FLYING,
] as const;

export const POKELOCKE_MVP_LEVEL_CAPS = [15, 22] as const;
