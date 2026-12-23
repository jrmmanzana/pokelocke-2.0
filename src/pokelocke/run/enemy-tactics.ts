/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { PokemonType } from "#enums/pokemon-type";
import { PLAYSTYLES, type Playstyle } from "#pokelocke/run/playstyles";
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

interface BossTemper {
  name: string;
  /** How much its own HP counts against the damage it deals. */
  caution: number;
}

const TEMPERS: readonly BossTemper[] = [
  { name: "bold", caution: 0.7 },
  { name: "balanced", caution: 1 },
  { name: "careful", caution: 1.35 },
];

const BOLD_TYPES: readonly (PokemonType | undefined)[] = [
  PokemonType.FIGHTING,
  PokemonType.FIRE,
  PokemonType.DRAGON,
  PokemonType.ELECTRIC,
  PokemonType.DARK,
  PokemonType.FLYING,
];
const CAREFUL_TYPES: readonly (PokemonType | undefined)[] = [
  PokemonType.STEEL,
  PokemonType.ROCK,
  PokemonType.WATER,
  PokemonType.PSYCHIC,
  PokemonType.GRASS,
  PokemonType.FAIRY,
];

/**
 * Bold bosses fight on and sacrifice, careful ones protect their team.
 * It follows from the type a boss specializes in, so that players can learn it. The same boss is always the same.
 */
export function getBossTemper(): BossTemper {
  const opponent = getOpponent();
  const type = opponent?.typeHint;
  if (type === undefined) {
    return TEMPERS[(opponent?.trainerType ?? 1) % TEMPERS.length];
  }
  return TEMPERS[BOLD_TYPES.includes(type) ? 0 : CAREFUL_TYPES.includes(type) ? 2 : 1];
}

/** Bosses from before there were playstyles are balanced. */
export function getPlaystyle(): Playstyle {
  return PLAYSTYLES[getOpponent()?.playstyle ?? "balanced"];
}

/** The type a team member turns into as soon as it is sent out, if the plan says so. */
export function getPlannedTeraType(teamIndex: number): PokemonType | undefined {
  return getOpponent()?.team[teamIndex]?.teraType;
}
