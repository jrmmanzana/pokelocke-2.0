/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { TrainerType } from "#enums/trainer-type";
import type { PokelockeStepPlan } from "#pokelocke/run/run-node";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { withScreen } from "#pokelocke/ui/scene-change";
import { trainerConfigs } from "#trainers/trainer-config";

interface RivalLines {
  greeting: string;
  parting: string;
}

const LINES: Partial<Record<TrainerType, RivalLines>> = {
  [TrainerType.RIVAL]: {
    greeting: "Hey, wait for me! I just got my first Pokemon, too. You know what that means. Let's battle!",
    parting: "Aw, we only know one move! Just you wait. Next time we will have a whole team.",
  },
  [TrainerType.RIVAL_4]: {
    greeting: "Three badges already? Same here! Meet my new team. Let me patch up yours first. I want no excuses!",
    parting: "I had a plan for everything, except for you. I need to rethink my team. See you at the League!",
  },
  [TrainerType.RIVAL_6]: {
    greeting:
      "I knew you would make it here. You know some of my team, but not all of it! Rest up, and give me your best!",
    parting: "That was the best battle of my life. There is a town ahead. Get ready, and then win the whole thing!",
  },
};

function getName({ opponent }: PokelockeStepPlan): string {
  const { name, nameFemale } = trainerConfigs[opponent!.trainerType];
  return opponent!.female ? nameFemale : name;
}

/** The rival is after a fair fight, so the party gets healed first, unless it is brand new. */
export async function meetRival(step: PokelockeStepPlan): Promise<void> {
  const { trainerType, female, isBeginner } = step.opponent!;
  await withScreen(
    () => EncounterScreen.open(getName(step), trainerConfigs[trainerType].getSpriteKey(female)),
    async screen => {
      await screen.talk(LINES[trainerType]!.greeting);
      if (!isBeginner) {
        await screen.healTeam();
      }
    },
  );
}

/** What the rival says after losing. */
export function getRivalParting(step: PokelockeStepPlan): string {
  return `${getName(step)}: ${LINES[step.opponent!.trainerType]!.parting}`;
}
