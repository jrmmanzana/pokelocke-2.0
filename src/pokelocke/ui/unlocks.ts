/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities } from "#data/data-lists";
import { POKELOCKE_ACHIEVEMENTS, type PokelockeAchievement } from "#pokelocke/rules/achievements";
import { CATCHES_PER_EGG, getProgress, isLegendaryStarter, type PokelockeUnlockEvent } from "#pokelocke/rules/unlocks";
import type { PokelockeSystemData } from "#pokelocke/run/run-state";
import { type ListEntry, ListScreen, type ListTab } from "#pokelocke/ui/list-screen";
import { say } from "#pokelocke/ui/menu";
import { getPokemonSpecies } from "#utils/pokemon-utils";

export async function announceUnlocks(events: readonly PokelockeUnlockEvent[]): Promise<void> {
  for (const event of events) {
    globalScene.playSound("level_up_fanfare");
    if (event.kind === "egg") {
      const { name } = getPokemonSpecies(event.speciesId);
      await say(
        `That makes ${CATCHES_PER_EGG} catches: you received an egg!$It hatched into ${name}! You can start your next run with it.`,
      );
    } else if (event.kind === "hiddenAbility") {
      const { name, abilityHidden } = getPokemonSpecies(event.speciesId);
      await say(
        `${name} won a run as your starter!$From now on it can start with its hidden ability, ${allAbilities[abilityHidden].name}.`,
      );
    } else {
      const { description, speciesId } = event.achievement;
      await say(`Achievement: ${description}!$${getPokemonSpecies(speciesId).name} is now available as a starter.`);
    }
  }
}

/** Every achievement with its reward, legendaries on their own tab. */
export function createAchievementScreen(system: PokelockeSystemData): ListScreen<null> {
  const isUnlocked = ({ speciesId }: PokelockeAchievement) => system.permanentStarterUnlocks.includes(speciesId);
  const done = POKELOCKE_ACHIEVEMENTS.filter(isUnlocked).length;
  const createTab = (name: string, icon: string, filter: (entry: PokelockeAchievement) => boolean): ListTab<null> => ({
    name,
    icon,
    empty: "Nothing here yet.",
    entries: () =>
      POKELOCKE_ACHIEVEMENTS.filter(filter).map<ListEntry<null>>(achievement => {
        const { speciesId, description, counter, goal } = achievement;
        const progress = Math.min(getProgress(system, counter), goal);
        return {
          label: getPokemonSpecies(speciesId).name,
          value: null,
          detail: isUnlocked(achievement) ? "Unlocked" : `${progress}/${goal}`,
          description: `${description}.`,
          species: { id: speciesId },
          dimmed: !isUnlocked(achievement),
        };
      }),
  });

  const caught = getProgress(system, "caught-total");
  return new ListScreen<null>({
    name: "achievements",
    title: "Achievements",
    status: () =>
      `${done}/${POKELOCKE_ACHIEVEMENTS.length}   Next egg in ${CATCHES_PER_EGG - (caught % CATCHES_PER_EGG)}`,
    colors: { page: 0x6850a0, stripe: 0x745cac, panel: 0x382868 },
    tabs: [
      createTab("Legendary", "legend_plate", ({ speciesId }) => isLegendaryStarter(speciesId)),
      createTab("Others", "oval_stone", ({ speciesId }) => !isLegendaryStarter(speciesId)),
      createTab("Unlocked", "leaders_crest", isUnlocked),
    ],
  });
}
