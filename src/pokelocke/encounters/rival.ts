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
    greeting: "There you are! One badge already? Me too. Let me patch up your team, and then we find out who is ahead!",
    parting: "Fine, you are ahead. For now! I will be back with a bigger team.",
  },
  [TrainerType.RIVAL_4]: {
    greeting: "Five badges, and still standing? Then I can stop holding back. Heal up first. I want no excuses!",
    parting: "I had a plan for everything, except for you. See you at the League!",
  },
  [TrainerType.RIVAL_6]: {
    greeting: "I knew you would make it here. Only one of us goes on to the League. Rest up, and give me your best!",
    parting: "That was the best battle of my life. Go on, and win the whole thing!",
  },
};

function getName({ opponent }: PokelockeStepPlan): string {
  const { name, nameFemale } = trainerConfigs[opponent!.trainerType];
  return opponent!.female ? nameFemale : name;
}

/** The rival is after a fair fight, so the party gets healed first. */
export async function meetRival(step: PokelockeStepPlan): Promise<void> {
  const { trainerType, female } = step.opponent!;
  await withScreen(
    () => EncounterScreen.open(getName(step), trainerConfigs[trainerType].getSpriteKey(female)),
    async screen => {
      await screen.talk(LINES[trainerType]!.greeting);
      await screen.healTeam();
    },
  );
}

/** What the rival says after losing. */
export function getRivalParting(step: PokelockeStepPlan): string {
  return `${getName(step)}: ${LINES[step.opponent!.trainerType]!.parting}`;
}
