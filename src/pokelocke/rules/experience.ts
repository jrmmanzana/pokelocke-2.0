/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { BattleType } from "#enums/battle-type";

/**
 * A run has far fewer battles than a regular game. With this, a team that never trains in town stays a few levels
 * below the cap, which is where nobody can go beyond. Turning down every battle on offer costs about one level more.
 */
const EXP_MULTIPLIER = 2.5;
const TRAINER_MULTIPLIER = 1.5;

/** Give everyone who is still standing the same experience, whether they fought or not. */
export function sharePokelockeExp(expValue: number): void {
  const { phaseManager, currentBattle } = globalScene;
  const isTrainer = currentBattle.battleType === BattleType.TRAINER;
  const exp = Math.floor(expValue * EXP_MULTIPLIER * (isTrainer ? TRAINER_MULTIPLIER : 1));
  const cap = globalScene.getMaxExpLevel();
  globalScene.getPlayerParty().forEach((pokemon, index) => {
    if (pokemon.hp > 0 && pokemon.level < cap) {
      phaseManager.unshiftNew(pokemon.isOnField() ? "ExpPhase" : "ShowPartyExpBarPhase", index, exp);
    }
  });
}
