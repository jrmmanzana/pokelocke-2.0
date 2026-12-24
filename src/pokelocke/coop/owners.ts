/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { PlayerPokemon } from "#field/pokemon";
import { addPokelockeBagItem, asPartner, removePokelockeBagItem } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** Two friends do this run together. Each has their own Pokemon, and every battle is a double battle. */
export function isCoop(session = globalScene.pokelocke): boolean {
  return !!session?.coop;
}

/** Whether a Pokemon belongs to the friend, whose browser only shows the run. */
export function isPartners(pokemon: { id: number }, session = globalScene.pokelocke): boolean {
  return !!session?.coop?.partnerIds.includes(pokemon.id);
}

/**
 * Deal out a party. The first two are in battle, so they have to belong to one player each.
 * @returns The party in its new order
 */
export function dealParty(session: PokelockeSessionData, party: readonly PlayerPokemon[]): PlayerPokemon[] {
  const own = party.filter((_, index) => index % 2 === 0);
  const partners = party.filter((_, index) => index % 2 === 1);
  session.coop = { partnerIds: partners.map(({ id }) => id) };
  return [...own.slice(0, 1), ...partners.slice(0, 1), ...own.slice(1), ...partners.slice(1)];
}

/**
 * Who can take a place in battle. Everybody sends out their own Pokemon,
 * but whoever has nobody left makes room for the other player's.
 * @param slot - The place, which still belongs to whoever is there or was there last
 */
export function getReplacements(slot: number): PlayerPokemon[] {
  const party = globalScene.getPlayerParty();
  const bench = party.filter(
    (pokemon, index) => index >= globalScene.currentBattle.getBattlerCount() && pokemon.isAllowedInBattle(),
  );
  if (!isCoop() || !party[slot]) {
    return bench;
  }
  const isPartnersPlace = isPartners(party[slot]);
  const own = bench.filter(pokemon => isPartners(pokemon) === isPartnersPlace);
  // Somebody who can still fight can only make room for a friend of the same player.
  return own.length > 0 || party[slot].isAllowedInBattle() ? own : bench;
}

/** How many Pokemon each player can have along. */
export const COOP_PARTY_SIZE = 3;

/** Whether a player can take one more Pokemon along. An egg takes up a place of whoever runs the game. */
export function hasCoopRoom(session: PokelockeSessionData, forPartner: boolean): boolean {
  return countAlong(session, forPartner) < COOP_PARTY_SIZE;
}

/** How many places in the party a player takes up. */
export function countAlong(session: PokelockeSessionData, ofPartner: boolean): number {
  const members = globalScene.getPlayerParty().filter(pokemon => isPartners(pokemon, session) === ofPartner);
  return members.length + (!ofPartner && session.favor?.id === "egg" ? 1 : 0);
}

/** Whether a friend looks after this Pokemon. While they are away, whoever runs the game does. */
export function isUpToFriend(pokemon: { id: number }, session = globalScene.pokelocke): boolean {
  return isPartners(pokemon, session) && !!getPvpHost()?.isGuestHere;
}

/**
 * @param duel - Whose single battle comes next, if it is one
 * @returns The party with one Pokemon of each player in front, or of whoever fights alone, as long as they have any left
 */
export function getBattleOrder(session: PokelockeSessionData, duel?: "own" | "partner"): PlayerPokemon[] {
  const party = globalScene.getPlayerParty();
  const living = party.filter(pokemon => !pokemon.isFainted());
  const leads = (duel ? [duel === "partner"] : [false, true]).flatMap(
    isFriends => living.find(pokemon => isPartners(pokemon, session) === isFriends) ?? [],
  );
  return leads.length < (duel ? 1 : 2) ? [...party] : [...leads, ...party.filter(pokemon => !leads.includes(pokemon))];
}

/**
 * Who throws a ball from a place in battle: the first belongs to whoever runs the game, the second to the friend.
 * This holds even if the other player's Pokemon stands there, so that somebody with nobody left can catch one.
 */
export function isPartnersThrow(slot: number): boolean {
  return isCoop() && slot % 2 === 1;
}

/** Let the friend begin with as many balls as the other player, and with half of everything else. */
export function shareStartingBag(session: PokelockeSessionData): void {
  if (!session.coop) {
    return;
  }
  const partners = asPartner(session);
  for (const { itemId, quantity } of [...session.bag]) {
    if (getPokelockeItemDefinition(itemId)?.category === "pokeball") {
      addPokelockeBagItem(partners, itemId, quantity);
    } else if (quantity > 1) {
      const half = Math.floor(quantity / 2);
      removePokelockeBagItem(session, itemId, half);
      addPokelockeBagItem(partners, itemId, half);
    }
  }
}
