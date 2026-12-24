/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities } from "#data/data-lists";
import type { PlayerPokemon } from "#field/pokemon";
import { isUpToFriend } from "#pokelocke/coop/owners";
import { canUseAbilityCapsule, useAbilityCapsule } from "#pokelocke/items/ability-capsule";
import { equipPokelockeHeldItem, getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { describeEvolutions, getItemEvolution, useEvolutionItem } from "#pokelocke/items/evolution-items";
import {
  getPokelockeItemDefinition,
  getPokelockeItemLabel,
  isStoneOrCrystal,
  MAX_MUSHROOMS,
  type PokelockeItemCategory,
  type PokelockeItemDefinition,
} from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import {
  canUseTeraShard,
  getShardType,
  hasEatenMushrooms,
  useMaxMushrooms,
  useTeraShard,
} from "#pokelocke/items/power-items";
import { getFormsFor } from "#pokelocke/rules/battle-forms";
import { BATTLE_POWERS } from "#pokelocke/rules/battle-powers";
import { canMakeUseOf, describePowerGift, describePowerItem, type PowerGift } from "#pokelocke/rules/power-gifts";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import type { TownVisitResult } from "#pokelocke/town/town-visit";
import { describePokemon } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";
import { type ListEntry, ListScreen, type ListTab } from "#pokelocke/ui/list-screen";
import { choose, confirmChoice, getTypeName, say } from "#pokelocke/ui/menu";
import { TeamScreen } from "#pokelocke/ui/team-screen";

const POCKETS: readonly [name: string, icon: string, ...categories: PokelockeItemCategory[]][] = [
  ["Medicine", "potion", "medicine"],
  ["Poke Balls", "pb", "pokeball"],
  ["Held items", "leftovers", "heldItem"],
  ["Special", "ability_capsule", "special", "power", "evolution"],
];

/** @returns `"left"` if the town has to make way for an evolution */
export async function openBag(session: PokelockeSessionData): Promise<TownVisitResult> {
  const screen = new ListScreen<string>({
    name: "bag",
    title: "Bag",
    art: "pokelocke_bag",
    color: 0x983838,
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
                description: describeItem(session, item),
                detail: `x${quantity}`,
                icon: getItemFrame(itemId),
              },
            ]
          : [];
      }),
    ],
  };
}

function describeItem(session: PokelockeSessionData, { id, category, description }: PokelockeItemDefinition): string {
  if (category === "evolution") {
    return describeEvolutions(id);
  }
  return category === "power" || isStoneOrCrystal(id) ? describePowerItem(session, id) : description;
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
        "Use",
        undefined,
        true,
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
    case "power":
      return usePowerItem(session, itemId);
    case "special":
      return openCapsule(session);
    case "heldItem":
      return offerHeldItem(session, itemId);
  }
}

async function offerHeldItem(session: PokelockeSessionData, itemId: string): Promise<void> {
  const holder = await pickPartyMember(
    `Give the ${getPokelockeItemLabel(itemId)} to whom?`,
    pokemon => canMakeUseOf(session, itemId, pokemon),
    "Give item",
  );
  if (holder === "nobody") {
    return say("Nobody in your party can use it right now. It is safe in your bag.");
  }
  if (holder) {
    await giveItem(session, holder, itemId);
  }
}

/** Tell the player what came with a new power, and let somebody hold it right away. */
export async function presentPowerGift(session: PokelockeSessionData, gift: PowerGift): Promise<void> {
  const { itemId } = gift;
  await say(describePowerGift(session, gift));
  const user = globalScene
    .getPlayerParty()
    .find(pokemon => canMakeUseOf(session, itemId, pokemon) && !isUpToFriend(pokemon));
  if (session.coop || !isStoneOrCrystal(itemId) || !user) {
    return;
  }
  const held = getPokelockeHeldItemSlot(session, user.id);
  const swap = held ? ` The ${getPokelockeItemLabel(held.itemId)} would go to the bag.` : "";
  if (await confirmChoice(`Let ${user.getNameToRender()} hold the ${getPokelockeItemLabel(itemId)} now?${swap}`)) {
    await giveItem(session, user, itemId);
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
  const candidates = globalScene
    .getPlayerParty()
    .filter(pokemon => getItemEvolution(pokemon, itemId) && !isUpToFriend(pokemon));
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

/** Mushrooms and shards are used up on one Pokemon. Stones and crystals are held. */
export async function usePowerItem(session: PokelockeSessionData, itemId: string): Promise<void> {
  const label = getPokelockeItemLabel(itemId);
  if (itemId === MAX_MUSHROOMS) {
    const eater = await pickPartyMember(
      `Give the ${label} to whom?`,
      pokemon =>
        getFormsFor(pokemon.species.speciesId, pokemon.getFormKey(), "dynamax").length > 0
        && !hasEatenMushrooms(session, pokemon.id),
      "Give",
    );
    if (eater === "nobody") {
      return say("Nobody in your party needs them right now. They are safe in your bag.");
    }
    if (eater && useMaxMushrooms(session, eater)) {
      globalScene.playSound("se/restore");
      await say(`${eater.getNameToRender()} can Gigantamax from now on!`);
    }
    return;
  }

  const type = getShardType(itemId);
  if (type === undefined) {
    return offerHeldItem(session, itemId);
  }
  const user = await pickPartyMember(
    `Whose Tera Type should be ${getTypeName(type)}?`,
    pokemon => canUseTeraShard(pokemon, itemId),
    "Use",
    pokemon => `Tera: ${getTypeName(pokemon.getTeraType())}`,
  );
  if (user === "nobody") {
    return say("It would not change anybody in your party. It is safe in your bag.");
  }
  if (!user) {
    return;
  }
  const name = user.getNameToRender();
  const isSure = await confirmChoice(
    `Change the Tera Type of ${name} from ${getTypeName(user.getTeraType())} to ${getTypeName(type)}?`,
  );
  if (isSure && useTeraShard(session, user, itemId)) {
    globalScene.playSound("se/restore");
    await say(`The Tera Type of ${name} is now ${getTypeName(type)}!`);
  }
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

/**
 * Show the party, to pick somebody from it.
 * @param action - Name of the option that picks a Pokemon
 * @param getTag - Something to know about each Pokemon
 * @param includesFriends - Whether this is fine with the Pokemon of a friend, who looks after them otherwise
 * @returns The chosen Pokemon, `null` if the player backed out or `"nobody"` if none was eligible
 */
export async function pickPartyMember(
  prompt: string,
  filter: (pokemon: PlayerPokemon) => boolean = () => true,
  action = "Choose",
  getTag?: (pokemon: PlayerPokemon) => string,
  includesFriends = false,
): Promise<PlayerPokemon | "nobody" | null> {
  const team = globalScene.getPlayerParty();
  const isEligible = (pokemon: PlayerPokemon) => filter(pokemon) && (includesFriends || !isUpToFriend(pokemon));
  const index = team.findIndex(isEligible);
  if (index < 0) {
    return "nobody";
  }
  const screen = new TeamScreen({
    title: prompt,
    team,
    index,
    action,
    dimsObstacles: true,
    getTag,
    getObstacle: pokemon =>
      isEligible(pokemon)
        ? null
        : filter(pokemon)
          ? "That is up to your friend."
          : `It won't work on ${pokemon.getNameToRender()}.`,
  });
  const choice = await screen.ask();
  screen.close();
  return choice === null ? null : team[choice];
}
