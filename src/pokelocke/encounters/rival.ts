/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { TrainerType } from "#enums/trainer-type";
import { findFirstPokemon } from "#pokelocke/encounters/first-pokemon";
import {
  pickLine,
  RIVAL_GREETINGS,
  RIVAL_HEALS,
  RIVAL_LOSSES,
  RIVAL_REMATCH,
  RIVAL_WINS,
  type RivalMoment,
} from "#pokelocke/encounters/lines";
import { getPlannedSpecies } from "#pokelocke/run/battle-setup";
import type { PokelockeStepPlan } from "#pokelocke/run/run-node";
import type { PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { withScreen } from "#pokelocke/ui/scene-change";
import { trainerConfigs } from "#trainers/trainer-config";

const MOMENTS: Partial<Record<TrainerType, RivalMoment>> = {
  [TrainerType.RIVAL]: "first",
  [TrainerType.RIVAL_4]: "second",
  [TrainerType.RIVAL_6]: "last",
};

function getName({ opponent }: PokelockeStepPlan): string {
  const { name, nameFemale } = trainerConfigs[opponent!.trainerType];
  return opponent!.female ? nameFemale : name;
}

/** The names of the first Pokemon of both, as far as they are there. */
function getNames(battle: PokelockeBattlePlan) {
  const first = findFirstPokemon(globalScene.pokelocke!);
  const { team } = battle.step.opponent!;
  return {
    ...(first.where === "party" ? { S: first.name } : {}),
    // A friend who plays the bosses may have put together a team without it.
    ...(team.some(({ set }) => set) ? {} : { R: getPlannedSpecies(battle, team.length - 1).name }),
  };
}

/** The rival is after a fair fight, so the party gets healed first, unless it is brand new. */
export async function meetRival(battle: PokelockeBattlePlan): Promise<void> {
  const { step } = battle;
  const { trainerType, female, isBeginner } = step.opponent!;
  const moment = MOMENTS[trainerType]!;
  const greetings = [...RIVAL_GREETINGS[moment], ...(moment === "second" ? [RIVAL_REMATCH] : [])];
  await withScreen(
    () => EncounterScreen.open(getName(step), trainerConfigs[trainerType].getSpriteKey(female)),
    async screen => {
      await screen.talk(pickLine(`rival-${moment}`, greetings, getNames(battle)));
      if (!isBeginner) {
        await screen.talk(pickLine("rival-heal", RIVAL_HEALS));
        await screen.healTeam();
      }
    },
  );
}

/** What the rival says after losing. */
export function getRivalParting(battle: PokelockeBattlePlan): string {
  const moment = MOMENTS[battle.step.opponent!.trainerType]!;
  return `${getName(battle.step)}: ${pickLine(`rival-${moment}-lost`, RIVAL_LOSSES[moment], getNames(battle))}`;
}

/** What the rival says after winning the very first battle. Later on, there is nothing to joke about. */
export function getRivalCheer(battle: PokelockeBattlePlan): string | null {
  const { isRival, opponent } = battle.step;
  return isRival && opponent!.isBeginner
    ? `${getName(battle.step)}: ${pickLine("rival-first-won", RIVAL_WINS, getNames(battle))}`
    : null;
}
