/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities } from "#data/data-lists";
import type { PlayerPokemon } from "#field/pokemon";
import { canUseAbilityCapsule, useAbilityCapsule } from "#pokelocke/items/ability-capsule";
import { equipPokelockeHeldItem, getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { describeEvolutions, getItemEvolution, useEvolutionItem } from "#pokelocke/items/evolution-items";
import {
  getPokelockeItemDefinition,
  getPokelockeItemLabel,
  type PokelockeItemCategory,
} from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import { BATTLE_POWERS } from "#pokelocke/rules/battle-powers";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import type { TownVisitResult } from "#pokelocke/town/town-visit";
import { describePokemon } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";
import { type ListEntry, ListScreen, type ListTab } from "#pokelocke/ui/list-screen";
import { choose, confirmChoice, say } from "#pokelocke/ui/menu";

const POCKETS: readonly [name: string, icon: string, ...categories: PokelockeItemCategory[]][] = [
  ["Medicine", "potion", "medicine"],
  ["Poke Balls", "pb", "pokeball"],
  ["Held items", "leftovers", "heldItem"],
  ["Special", "ability_capsule", "special", "evolution"],
];

/** @returns `"left"` if the town has to make way for an evolution */
export async function openBag(session: PokelockeSessionData): Promise<TownVisitResult> {
  const screen = new ListScreen<string>({
    name: "bag",
    title: "Bag",
    art: "pokelocke_bag",
    colors: { page: 0xd87048, stripe: 0xe08058, panel: 0x983838 },
    tabs: POCKETS.map(([name, icon, ...categories]) => createPocket(session, name, icon, categories)),
  });

  while (true) {
    const itemId = await screen.ask();
    if (itemId === null) {
      screen.close();
      return "stay";
    }
    if (getPokelockeItemDefinition(itemId)?.category === "evolution") {
      if (await offerEvolution(session, itemId, "Back")) {
        screen.close();
        return "left";
      }
    } else {
      await useItem(session, itemId);
    }
  }
}

function createPocket(
  session: PokelockeSessionData,
  name: string,
  icon: string,
  categories: readonly PokelockeItemCategory[],
): ListTab<string> {
  return {
    name,
    icon,
    empty: "This pocket is empty.",
    entries: () => [
      ...(categories.includes("special") ? listPowers(session) : []),
      ...session.bag.flatMap<ListEntry<string>>(({ itemId, quantity }) => {
        const item = getPokelockeItemDefinition(itemId);
        return item && categories.includes(item.category)
          ? [
              {
                label: item.label,
                value: itemId,
                description: item.category === "evolution" ? describeEvolutions(itemId) : item.description,
                detail: `x${quantity}`,
                icon: getItemFrame(itemId),
              },
            ]
          : [];
      }),
    ],
  };
}

function listPowers(session: PokelockeSessionData): ListEntry<string>[] {
  return (session.battlePowers ?? []).map(power => {
    const { label, description, icon } = BATTLE_POWERS[power];
    return { label, value: power, description, detail: "Power", icon };
  });
}

async function useItem(session: PokelockeSessionData, itemId: string): Promise<void> {
  if (Object.hasOwn(BATTLE_POWERS, itemId)) {
    return say("This is used in battle, with the button next to Fight.");
  }
  const item = getPokelockeItemDefinition(itemId)!;
  switch (item.category) {
    case "pokeball":
      return say("Poke Balls are thrown in battle, once on every route.");
    case "medicine": {
      const patient = await pickPartyMember(
        `Use the ${item.label} on whom?`,
        pokemon => canUseMedicine(itemId, pokemon),
        pokemon => `${pokemon.getNameToRender()} ${pokemon.hp}/${pokemon.getMaxHp()}`,
      );
      if (patient === "nobody") {
        return say("It would not have any effect.");
      }
      if (patient && applyMedicine(session, itemId, patient)) {
        globalScene.playSound("se/restore");
        await patient.updateInfo(true);
        await say(`${patient.getNameToRender()} feels better.`);
      }
      return;
    }
    case "special":
      return openCapsule(session);
    case "heldItem": {
      const holder = await pickPartyMember(
        `Give the ${item.label} to whom?`,
        () => true,
        pokemon => {
          const held = getPokelockeHeldItemSlot(session, pokemon.id);
          return held
            ? `${pokemon.getNameToRender()} (${getPokelockeItemDefinition(held.itemId)?.label})`
            : describePokemon(pokemon);
        },
      );
      if (holder && holder !== "nobody") {
        await giveItem(session, holder, itemId);
      }
    }
  }
}

/**
 * Ask who should evolve with an item from the bag.
 * @returns Whether somebody is about to
 */
export async function offerEvolution(
  session: PokelockeSessionData,
  itemId: string,
  decline = "Keep it for later",
): Promise<boolean> {
  const label = getPokelockeItemLabel(itemId);
  const candidates = globalScene.getPlayerParty().filter(pokemon => getItemEvolution(pokemon, itemId));
  if (candidates.length === 0) {
    await say(`Nobody in your party can use the ${label}.`);
    return false;
  }
  const pokemon = await choose<PlayerPokemon | null>(`Use the ${label} on whom?`, [
    ...candidates.map(candidate => ({ label: describePokemon(candidate), value: candidate })),
    { label: decline, value: null },
  ]);
  return pokemon !== null && useEvolutionItem(session, pokemon, itemId);
}

async function openCapsule(session: PokelockeSessionData): Promise<void> {
  const patient = await pickPartyMember("Who should get their hidden ability?", canUseAbilityCapsule);
  if (patient === "nobody") {
    return say("Nobody in your party has a hidden ability left to unlock.");
  }
  if (!patient) {
    return;
  }
  const name = patient.getNameToRender();
  const hidden = allAbilities[patient.getSpeciesForm().abilityHidden];
  const isSure = await confirmChoice(
    `${name} has ${patient.getAbility().name}: ${patient.getAbility().description}$${hidden.name}: ${hidden.description}$Change ${patient.getAbility().name} to ${hidden.name}?`,
  );
  if (isSure && useAbilityCapsule(session, patient)) {
    globalScene.playSound("se/restore");
    await say(`${name} now has ${hidden.name}!`);
  }
}

export async function giveItem(session: PokelockeSessionData, pokemon: PlayerPokemon, itemId: string): Promise<void> {
  const result = equipPokelockeHeldItem(session, pokemon.id, itemId);
  if (!result.success) {
    return;
  }
  const label = getPokelockeItemDefinition(itemId)!.label;
  const returned = result.returnedItemId ? getPokelockeItemDefinition(result.returnedItemId)?.label : null;
  await say(
    `${pokemon.getNameToRender()} is now holding the ${label}.${returned ? ` The ${returned} went back to the bag.` : ""}`,
  );
}

/** @returns The chosen Pokemon, `null` if the player backed out or `"nobody"` if none was eligible */
export async function pickPartyMember(
  prompt: string,
  filter: (pokemon: PlayerPokemon) => boolean = () => true,
  getLabel: (pokemon: PlayerPokemon) => string = describePokemon,
): Promise<PlayerPokemon | "nobody" | null> {
  const candidates = globalScene.getPlayerParty().filter(filter);
  if (candidates.length === 0) {
    return "nobody";
  }
  return choose<PlayerPokemon | null>(prompt, [
    ...candidates.map(pokemon => ({ label: getLabel(pokemon), value: pokemon })),
    { label: "Back", value: null },
  ]);
}
