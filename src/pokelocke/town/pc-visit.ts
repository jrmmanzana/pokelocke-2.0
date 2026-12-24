/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { MoveId } from "#enums/move-id";
import type { PlayerPokemon } from "#field/pokemon";
import { COOP_PARTY_SIZE, hasCoopRoom, isCoop, isPartners } from "#pokelocke/coop/owners";
import { getPokelockeBagQuantity, getPokelockeHeldItemSlot, unequipPokelockeHeldItem } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { clearNewMoves, getNewMoves } from "#pokelocke/rules/move-pool";
import { canMakeUseOf } from "#pokelocke/rules/power-gifts";
import { depositPokemon, getPartyLimit, hasEgg, loadBoxPokemon, withdrawPokemon } from "#pokelocke/run/living-box";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { giveItem, pickPartyMember } from "#pokelocke/town/bag-visit";
import type { TownVisitResult } from "#pokelocke/town/town-visit";
import { type BoxPlace, BoxScreen } from "#pokelocke/ui/box-screen";
import { describePokemon, getSavedName } from "#pokelocke/ui/format";
import { say } from "#pokelocke/ui/menu";
import { MovesScreen } from "#pokelocke/ui/moves-screen";
import { pickOption } from "#pokelocke/ui/option-menu";
import { renamePokemon } from "#pokelocke/ui/rename";
import { showSummary } from "#pokelocke/ui/summary-screen";

/** Look after the party and the box until the player is done. */
export async function visitPc(session: PokelockeSessionData): Promise<TownVisitResult> {
  const screen = new BoxScreen(session);
  while (true) {
    const choice = await screen.ask();
    let result: TownVisitResult = "stay";
    switch (choice.kind) {
      case "back":
        screen.close();
        return "stay";
      case "trainAll":
        result = await trainParty(session);
        break;
      case "party":
        result = await managePartyMember(session, globalScene.getPlayerParty()[choice.index], screen);
        break;
      case "box":
        await manageBoxed(session, choice.index, screen);
        break;
      case "move":
        await movePokemon(session, choice.from, choice.to);
    }
    if (result === "left") {
      screen.close();
      return "left";
    }
  }
}

async function trainParty(session: PokelockeSessionData): Promise<TownVisitResult> {
  if (startTraining(session)) {
    return "left";
  }
  await say(`Everyone is already at the Lv. ${session.currentLevelCap} cap.`);
  return "stay";
}

/**
 * Queue up everything it takes to bring the party to the level cap.
 * @param filter - Who should train. Everybody by default
 * @returns Whether anyone needed it. If so, the town has to make way
 */
export function startTraining(
  { currentLevelCap }: PokelockeSessionData,
  filter: (pokemon: PlayerPokemon) => boolean = () => true,
): boolean {
  const trainees = globalScene.getPlayerParty().filter(pokemon => pokemon.level < currentLevelCap && filter(pokemon));
  for (const pokemon of trainees) {
    levelUp(pokemon, currentLevelCap);
  }
  return trainees.length > 0;
}

function levelUp(pokemon: PlayerPokemon, level: number): void {
  const index = globalScene.getPlayerParty().indexOf(pokemon);
  globalScene.phaseManager.unshiftNew("PokelockeLevelUpPhase", index, level);
}

async function giveCandy(session: PokelockeSessionData, pokemon: PlayerPokemon): Promise<TownVisitResult> {
  const cap = session.currentLevelCap;
  if (pokemon.level >= cap) {
    await say(`${pokemon.getNameToRender()} is already at the Lv. ${cap} cap.`);
    return "stay";
  }
  const next = pokemon.level + 1;
  const level = await pickOption<number | null>(`${describePokemon(pokemon)}. Up to which level?`, [
    { label: `Up to Lv. ${cap}`, value: cap },
    ...(next < cap ? [{ label: `Just one: Lv. ${next}`, value: next }] : []),
    { label: "Back", value: null },
  ]);
  if (level === null) {
    return "stay";
  }
  levelUp(pokemon, level);
  return "left";
}

async function managePartyMember(
  session: PokelockeSessionData,
  pokemon: PlayerPokemon,
  screen: BoxScreen,
): Promise<TownVisitResult> {
  const party = globalScene.getPlayerParty();
  if (isUpToFriend(session, pokemon)) {
    await showSummary(pokemon, party);
    return "stay";
  }
  const newMoves = getNewMoves(session, pokemon.id).length;
  // An evolution that was stopped before can be caught up on, even at the level cap.
  const evolution = pokemon.getEvolution();
  const action = await pickOption<
    "candy" | "evolve" | "moves" | "item" | "summary" | "rename" | "move" | "lead" | "deposit" | "back"
  >(`What about ${pokemon.getNameToRender()}?`, [
    { label: "Rare Candy", value: "candy" },
    ...(evolution ? [{ label: "Evolve", value: "evolve" } as const] : []),
    { label: newMoves > 0 ? `Moves (${newMoves} new)` : "Moves", value: "moves" },
    { label: "Held item", value: "item" },
    { label: "Summary", value: "summary" },
    { label: "Rename", value: "rename" },
    { label: "Swap place", value: "move" },
    ...(party.indexOf(pokemon) > 0 ? [{ label: "Make lead", value: "lead" } as const] : []),
    ...(party.length > 1 ? [{ label: "Send to box", value: "deposit" } as const] : []),
    { label: "Back", value: "back" },
  ]);

  switch (action) {
    case "candy":
      return giveCandy(session, pokemon);
    case "evolve":
      globalScene.phaseManager.unshiftNew("EvolutionPhase", pokemon, evolution, pokemon.level);
      return "left";
    case "moves":
      await openMoves(session, pokemon);
      break;
    case "item":
      await manageHeldItem(session, pokemon);
      break;
    case "summary":
      await showSummary(pokemon, party);
      break;
    case "rename":
      await renamePokemon(pokemon);
      break;
    case "move":
      screen.pickUp({ kind: "party", index: party.indexOf(pokemon) });
      break;
    case "lead":
      party.splice(party.indexOf(pokemon), 1);
      party.unshift(pokemon);
      break;
    case "deposit": {
      const problem = getCoopProblem(session, pokemon, null);
      if (problem) {
        await say(problem);
      } else {
        deposit(session, pokemon);
      }
    }
  }
  return "stay";
}

/** Its item goes back to the bag, so that it is never stranded in the box. */
export function deposit(session: PokelockeSessionData, pokemon: PlayerPokemon): void {
  unequipPokelockeHeldItem(session, pokemon.id);
  depositPokemon(session, pokemon);
}

/** Trade places between a party member and a boxed Pokemon. */
export async function swapWithBox(
  session: PokelockeSessionData,
  outgoing: PlayerPokemon,
  boxIndex: number,
): Promise<void> {
  const party = globalScene.getPlayerParty();
  const entry = session.livingBox[boxIndex];
  const incoming = await loadBoxPokemon(session, boxIndex);
  // A friend may have changed something in the meantime.
  const partyIndex = party.indexOf(outgoing);
  deposit(session, outgoing);
  // It was just added at the end of the box.
  const newest = session.livingBox.pop()!;
  session.livingBox[session.livingBox.indexOf(entry)] = newest;
  party.splice(partyIndex, 0, incoming);
}

/** Move a Pokemon to another place. It trades places with whoever is there, and otherwise goes to the end. */
export async function movePokemon(session: PokelockeSessionData, from: BoxPlace, to: BoxPlace): Promise<void> {
  const party = globalScene.getPlayerParty();
  if (from.kind === to.kind) {
    reorder<unknown>(from.kind === "party" ? party : session.livingBox, from.index, to.index);
    return;
  }

  const entrants = [from, to].map(({ kind, index }) => (kind === "party" ? party : session.livingBox)[index]);
  if (entrants.some(entrant => entrant && isUpToFriend(session, entrant))) {
    await say("That is up to your friend.");
    return;
  }

  const [partyIndex, boxIndex] = from.kind === "party" ? [from.index, to.index] : [to.index, from.index];
  const isSwap = partyIndex < party.length && boxIndex < session.livingBox.length;
  const problem = getCoopProblem(session, party[partyIndex], from.kind === "box" || isSwap ? boxIndex : null);
  if (problem) {
    await say(problem);
    return;
  }
  if (isSwap) {
    return swapWithBox(session, party[partyIndex], boxIndex);
  }
  if (from.kind === "box" && party.length >= getPartyLimit(session)) {
    await say("The egg takes up the last place in your party.");
  } else if (from.kind === "box") {
    await withdrawPokemon(session, boxIndex);
  } else if (party.length > 1) {
    deposit(session, party[partyIndex]);
  } else {
    await say("You need at least one Pokemon with you.");
  }
}

/**
 * In a run for two, each player has their own places in the party, and needs somebody to fight with.
 * @param outgoing - Who goes to the box, if anybody
 * @param boxIndex - Who comes out of the box, if anybody
 * @returns What speaks against it, or `null`
 */
export function getCoopProblem(
  session: PokelockeSessionData,
  outgoing: PlayerPokemon | undefined,
  boxIndex: number | null,
): string | null {
  if (!isCoop(session)) {
    return null;
  }
  const party = globalScene.getPlayerParty().filter(pokemon => pokemon !== outgoing);
  const incoming = boxIndex === null ? null : session.livingBox[boxIndex];
  for (const isFriends of [false, true]) {
    const count =
      party.filter(pokemon => isPartners(pokemon, session) === isFriends).length
      + (incoming && isPartners(incoming, session) === isFriends ? 1 : 0);
    const isLosing = !!outgoing && isPartners(outgoing, session) === isFriends;
    if (count === 0 && isLosing) {
      return isFriends ? "Your friend needs at least one Pokemon." : "You need at least one Pokemon with you.";
    }
    if (count > COOP_PARTY_SIZE - (!isFriends && hasEgg(session) ? 1 : 0)) {
      return `${isFriends ? "Your friend" : "You"} can only take ${COOP_PARTY_SIZE} Pokemon along.`;
    }
  }
  return null;
}

function reorder<T>(list: T[], from: number, to: number): void {
  if (to < list.length) {
    [list[from], list[to]] = [list[to], list[from]];
  } else {
    list.push(...list.splice(from, 1));
  }
}

/** Whether a friend looks after this Pokemon. While they are away, whoever runs the game does. */
function isUpToFriend(session: PokelockeSessionData, pokemon: { id: number }): boolean {
  return isPartners(pokemon, session) && !!getPvpHost()?.isGuestHere;
}

async function manageBoxed(session: PokelockeSessionData, boxIndex: number, screen: BoxScreen): Promise<void> {
  const boxed = session.livingBox[boxIndex];
  if (isUpToFriend(session, boxed)) {
    const pokemon = await loadBoxPokemon(session, boxIndex);
    await showSummary(pokemon);
    pokemon.destroy();
    return;
  }
  const isPartyFull = isCoop(session)
    ? !hasCoopRoom(session, isPartners(boxed, session))
    : globalScene.getPlayerParty().length >= getPartyLimit(session);
  const action = await pickOption<"withdraw" | "move" | "summary" | "rename" | "back">(
    `What about ${getSavedName(boxed)}?`,
    [
      { label: isPartyFull ? "Swap into party" : "Add to party", value: "withdraw" },
      { label: "Swap place", value: "move" },
      { label: "Summary", value: "summary" },
      { label: "Rename", value: "rename" },
      { label: "Back", value: "back" },
    ],
  );

  // A friend may have changed something in the meantime.
  const index = session.livingBox.indexOf(boxed);
  if (action === "summary") {
    const pokemon = await loadBoxPokemon(session, index);
    await showSummary(pokemon);
    pokemon.destroy();
  } else if (action === "rename") {
    await renamePokemon(session.livingBox[index]);
  } else if (action === "move") {
    screen.pickUp({ kind: "box", index });
  } else if (action === "withdraw") {
    if (isPartyFull) {
      const outgoing = await pickPartyMember("Who should go to the box?");
      if (!outgoing || outgoing === "nobody") {
        return;
      }
      const problem = getCoopProblem(session, outgoing, session.livingBox.indexOf(boxed));
      if (problem) {
        return say(problem);
      }
      return swapWithBox(session, outgoing, session.livingBox.indexOf(boxed));
    }
    await withdrawPokemon(session, index);
  }
}

async function manageHeldItem(session: PokelockeSessionData, pokemon: PlayerPokemon): Promise<void> {
  const held = getPokelockeHeldItemSlot(session, pokemon.id);
  const heldLabel = held ? getPokelockeItemLabel(held.itemId) : null;
  const available = session.bag.filter(
    ({ itemId }) =>
      getPokelockeItemDefinition(itemId)?.category === "heldItem" && canMakeUseOf(session, itemId, pokemon),
  );
  if (!held && available.length === 0) {
    return say("There are no held items for it in your bag.");
  }

  const choice = await pickOption<string | null>(heldLabel ? `Holding the ${heldLabel}.` : "Holding nothing.", [
    ...available.map(({ itemId }) => ({
      label: `${getPokelockeItemLabel(itemId)} x${getPokelockeBagQuantity(session, itemId)}`,
      value: itemId,
    })),
    ...(held ? [{ label: "Take item", value: "take" }] : []),
    { label: "Back", value: null },
  ]);
  if (choice === "take") {
    unequipPokelockeHeldItem(session, pokemon.id);
    await say(`Took the ${heldLabel} from ${pokemon.getNameToRender()}.`);
  } else if (choice) {
    await giveItem(session, pokemon, choice);
  }
}

export async function openMoves(
  session: PokelockeSessionData,
  pokemon: PlayerPokemon,
  newMoves: readonly MoveId[] = getNewMoves(session, pokemon.id),
): Promise<void> {
  const screen = new MovesScreen(pokemon, newMoves);
  await screen.ask();
  clearNewMoves(session, pokemon.id);
  screen.close();
}
