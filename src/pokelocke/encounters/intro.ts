/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getNatureName, getNatureStatMultiplier } from "#data/nature";
import { Nature } from "#enums/nature";
import { EFFECTIVE_STATS, type EffectiveStat, Stat } from "#enums/stat";
import type { PlayerPokemon } from "#field/pokemon";
import { getImpression, isHelpless } from "#pokelocke/encounters/first-pokemon";
import { offerPokemon } from "#pokelocke/encounters/helpers";
import {
  FAREWELLS,
  FIRST_IMPRESSIONS,
  PROFESSOR_NAME,
  pickLine,
  SAME_AGAIN,
  SPARKLES,
  WELCOMES,
} from "#pokelocke/encounters/lines";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { waitForFade } from "#pokelocke/ui/menu";
import { PROFESSOR_SPRITE } from "#pokelocke/ui/professor-picture";

const FADE = 300;

const STAT_NAMES: Readonly<Record<EffectiveStat, string>> = {
  [Stat.ATK]: "Attack",
  [Stat.DEF]: "Defense",
  [Stat.SPATK]: "Special Attack",
  [Stat.SPDEF]: "Special Defense",
  [Stat.SPD]: "Speed",
};

const RULES = [
  "Eight badges, then the Elite Four and the Champion: that is the journey ahead of you.",
  "On every route you can catch one Pokemon: the first one you meet. If it gets away, that was your chance.",
  "A Pokemon that faints is gone for good. If your whole party faints, the journey is over.",
  "No Pokemon can grow past the level of the next gym's strongest, and items stay in the bag during a battle.",
  "The bar at the top shows what is ahead, up to the next town. A question mark is somebody you will meet on the way.",
];

/** The nature that raises one stat and lowers another. */
export function getNatureFor(best: EffectiveStat, worst: EffectiveStat): Nature {
  for (let nature = Nature.HARDY; nature <= Nature.QUIRKY; nature++) {
    if (getNatureStatMultiplier(nature, best) > 1 && getNatureStatMultiplier(nature, worst) < 1) {
      return nature;
    }
  }
  return Nature.HARDY;
}

/** The professor recognizes a Pokemon from the last run, and asks what it is like. */
async function askForNature(screen: EncounterScreen, name: string): Promise<Nature> {
  const toOption = (stat: EffectiveStat) => ({ label: STAT_NAMES[stat], value: stat });
  const best = await screen.pick<EffectiveStat | null>(
    `You know ${name} from your last journey, so it is in top shape! What is it best at?`,
    [...EFFECTIVE_STATS.map(toOption), { label: "A bit of everything", value: null }],
  );
  if (best === null) {
    return Nature.HARDY;
  }
  const worst = await screen.pick(
    `And what is ${name} not so good at?`,
    EFFECTIVE_STATS.filter(stat => stat !== best).map(toOption),
  );
  return getNatureFor(best, worst);
}

/** The professor welcomes the player before the first Pokemon is picked. The rules can be skipped. */
export async function welcome(): Promise<void> {
  const system = globalScene.gameData.pokelocke;
  const { ui } = globalScene;
  await waitForFade();
  await ui.fadeOut(FADE);
  const screen = await EncounterScreen.open(PROFESSOR_NAME, PROFESSOR_SPRITE);
  await ui.fadeIn(FADE);

  // The cancel button picks the last option, which has to be the way out.
  const wantsRules = await screen.pick(pickLine("welcome", system.knowsRules ? WELCOMES.again : WELCOMES.first), [
    { label: "How does it work?", value: true },
    { label: system.knowsRules ? "Pick my Pokemon" : "Skip", value: false },
  ]);
  if (wantsRules) {
    await screen.talk(...RULES);
  }
  system.knowsRules = true;
  await ui.fadeOut(FADE);
  screen.close();
  await ui.fadeIn(0);
}

/**
 * The professor sees the player off. The scene stays faded out, because the rival comes next.
 * @param isCarriedOver - Whether the starter was caught in the last run
 * @param isSameAgain - Whether the last run began with the same one
 */
export async function seeOff(
  session: PokelockeSessionData,
  starter: PlayerPokemon,
  isCarriedOver: boolean,
  isSameAgain = false,
): Promise<void> {
  const { ui } = globalScene;
  await waitForFade();
  await ui.fadeOut(FADE);
  const screen = await EncounterScreen.open(PROFESSOR_NAME, PROFESSOR_SPRITE);
  await ui.fadeIn(FADE);

  const name = starter.getNameToRender();
  const { speciesId } = starter.species;
  const comments = [
    ...FIRST_IMPRESSIONS[getImpression(speciesId)],
    ...(isSameAgain ? SAME_AGAIN : []),
    ...(starter.isShiny() ? SPARKLES : []),
  ];
  await screen.talk(pickLine("first-impression", comments, { S: name }));
  let farewell = pickLine("farewell", FAREWELLS, { S: name });
  if (isCarriedOver) {
    const nature = await askForNature(screen, name);
    starter.setNature(nature);
    starter.hp = starter.getMaxHp();
    screen.syncTeam();
    farewell = `${getNatureName(nature)}, then. I can see it! Good luck, you two!`;
  }
  if (isHelpless(speciesId)) {
    await offerPokemon(session, screen, `${name} cannot fight yet! You had better take one of these along.`, false);
    // That was the professor's one gift, so somebody else is at the end of the second route.
    const node = session.generatedPlan.nodes.find(({ encounter }) => encounter === "professor");
    if (node) {
      node.encounter = "person";
    }
  } else {
    await screen.talk(farewell);
  }

  await ui.fadeOut(FADE);
  screen.close();
  await ui.fadeIn(0);
}
