/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { PokemonType } from "#enums/pokemon-type";
import type { PokelockeTrainerPlan } from "#pokelocke/run/run-node";
import { peekPreviousPokelockeBattle } from "#pokelocke/run/run-progress";

function getOpponent(): PokelockeTrainerPlan | undefined {
  return globalScene.gameMode?.isNuzlockeRoguelite && globalScene.pokelocke
    ? peekPreviousPokelockeBattle(globalScene.pokelocke)?.step.opponent
    : undefined;
}

/** Gym leaders, hideout bosses, the Elite Four and the Champion never settle for a second-best move. */
export function isBossBattle(): boolean {
  return getOpponent()?.threatBand === "boss";
}

/** The type a team member turns into as soon as it is sent out, if the plan says so. */
export function getPlannedTeraType(teamIndex: number): PokemonType | undefined {
  return getOpponent()?.team[teamIndex]?.teraType;
}
