/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { PokemonType } from "#enums/pokemon-type";
import type { PokelockeTrainerPlan } from "#pokelocke/run/run-node";
import { peekPreviousPokelockeBattle } from "#pokelocke/run/run-progress";

/** How often, at most, a trainer settles for its second-best move. Predictable, but not a machine. */
const DEFAULT_CHANCE = 50;
const BOSS_CHANCE = 20;

function getOpponent(): PokelockeTrainerPlan | undefined {
  return globalScene.gameMode?.isNuzlockeRoguelite && globalScene.pokelocke
    ? peekPreviousPokelockeBattle(globalScene.pokelocke)?.step.opponent
    : undefined;
}

export function getSecondBestMoveChance(): number {
  return getOpponent()?.threatBand === "boss" ? BOSS_CHANCE : DEFAULT_CHANCE;
}

/** The type a team member turns into as soon as it is sent out, if the plan says so. */
export function getPlannedTeraType(teamIndex: number): PokemonType | undefined {
  return getOpponent()?.team[teamIndex]?.teraType;
}
