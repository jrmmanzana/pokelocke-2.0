/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { findFirstPokemon, getImpression } from "#pokelocke/encounters/first-pokemon";
import { CHAMPION_GREETINGS, CHAMPION_ON_LOSSES, CHAMPION_ON_UNDERDOG, pickLine } from "#pokelocke/encounters/lines";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { withScreen } from "#pokelocke/ui/scene-change";
import { trainerConfigs } from "#trainers/trainer-config";

/** A few words before the last battle. */
export async function meetChampion(session: PokelockeSessionData, { steps }: PokelockeNodePlan): Promise<void> {
  const config = trainerConfigs[steps[0].opponent!.trainerType];
  const { speciesId, name, where } = findFirstPokemon(session);
  const greetings = [
    ...CHAMPION_GREETINGS,
    ...(session.deathBox.length > 0 ? [CHAMPION_ON_LOSSES] : []),
    ...(where === "party" && getImpression(speciesId) === "weak" ? [CHAMPION_ON_UNDERDOG] : []),
  ];
  await withScreen(
    () => EncounterScreen.open(config.name, config.getSpriteKey()),
    screen => screen.talk(pickLine("champion", greetings, { S: name })),
  );
}
