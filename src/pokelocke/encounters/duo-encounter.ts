/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { answerDuo, getUpcomingDuo } from "#pokelocke/encounters/duo-plan";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { waitForFade } from "#pokelocke/ui/menu";
import { trainerConfigs } from "#trainers/trainer-config";

/** Let a pair of trainers offer a double battle, if one waits here. It takes two Pokemon to accept. */
export async function meetDuo(session: PokelockeSessionData): Promise<void> {
  const duo = getUpcomingDuo(session);
  if (!duo?.opponent || globalScene.getPokemonAllowedInBattle().length < 2) {
    return;
  }
  const { trainerType, team } = duo.opponent;
  const config = trainerConfigs[trainerType];
  const levels = team.map(member => member.level);

  const { ui } = globalScene;
  await waitForFade();
  await ui.fadeOut(300);
  const screen = await EncounterScreen.open(
    config.nameDouble,
    config.getSpriteKey(false, true),
    config.getSpriteKey(true, true),
  );
  await ui.fadeIn(300);
  await screen.talk("We only ever fight as a team. How about a double battle, your two against ours?");
  const isAccepted = await screen.pick(
    `We have ${team.length} Pokemon, up to Lv. ${Math.max(...levels)}. Beat us, and our best held item is yours!`,
    [
      { label: "Accept", value: true },
      { label: "No, thanks", value: false },
    ],
  );
  answerDuo(session, duo, isAccepted);
  await screen.talk(
    isAccepted ? "Great! The first two in your party will face us. Get them ready!" : "No hard feelings. Safe travels!",
  );
  await ui.fadeOut(300);
  screen.close();
  await ui.fadeIn(300);
}
