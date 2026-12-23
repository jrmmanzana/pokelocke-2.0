/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PokelockeStepPlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { withScreen } from "#pokelocke/ui/scene-change";
import { trainerConfigs } from "#trainers/trainer-config";

/** The grunt of the evil team attacks. There is no saying no to this one. */
export async function meetAmbush(session: PokelockeSessionData, { opponent }: PokelockeStepPlan): Promise<void> {
  const { trainerType, female } = opponent!;
  const config = trainerConfigs[trainerType];
  const { evilTeamName } = session.generatedPlan;
  await withScreen(
    () => EncounterScreen.open(`${evilTeamName} Grunt`, config.getSpriteKey(female && config.hasGenders)),
    screen =>
      screen.talk(
        `This one was about to hand me everything they own, and then you show up! ${evilTeamName} will teach you!`,
      ),
  );
}

/** What is said once the grunt has lost. */
export function getParting({ generatedPlan: { evilTeamName } }: PokelockeSessionData): string {
  return `Grunt: You will regret this! ${evilTeamName} never forgets a face!$Traveler: You saved me! I will not forget yours either.`;
}
