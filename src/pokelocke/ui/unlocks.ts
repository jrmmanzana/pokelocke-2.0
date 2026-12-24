/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities } from "#data/data-lists";
import type { SpeciesId } from "#enums/species-id";
import { POKELOCKE_ACHIEVEMENTS, type PokelockeAchievement } from "#pokelocke/rules/achievements";
import { getProgress, type PokelockeUnlockEvent } from "#pokelocke/rules/unlocks";
import type { PokelockeSystemData } from "#pokelocke/run/run-state";
import { type ListEntry, ListScreen, type ListTab } from "#pokelocke/ui/list-screen";
import { say } from "#pokelocke/ui/menu";
import { getPokemonSpecies } from "#utils/pokemon-utils";

export async function announceUnlocks(events: readonly PokelockeUnlockEvent[]): Promise<void> {
  for (const event of events) {
    globalScene.playSound("level_up_fanfare");
    if (event.kind === "caught") {
      await say(`From now on you can start a run with ${listNames(event.speciesIds)}!`);
    } else if (event.kind === "shiny") {
      await say(`You won with ${listNames(event.speciesIds)}!$They can be shiny when you start a run with them.`);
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

function listNames(speciesIds: readonly SpeciesId[]): string {
  const names = speciesIds.map(speciesId => getPokemonSpecies(speciesId).name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
}

/** Every achievement with its reward. */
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

  return new ListScreen<null>({
    name: "achievements",
    title: "Achievements",
    status: () => `${done}/${POKELOCKE_ACHIEVEMENTS.length}`,
    color: 0x503890,
    tabs: [createTab("All", "legend_plate", () => true), createTab("Unlocked", "leaders_crest", isUnlocked)],
  });
}
