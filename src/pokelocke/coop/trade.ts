/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { COOP_PARTY_SIZE, countAlong, isPartners } from "#pokelocke/coop/owners";
import { unequipPokelockeHeldItem } from "#pokelocke/items/bag";
import type { SpeciesView } from "#pokelocke/pvp/protocol";
import { depositPokemon } from "#pokelocke/run/living-box";
import type { PokelockeSessionData, TradeOffer } from "#pokelocke/run/run-state";
import { getSavedName } from "#pokelocke/ui/format";
import type { PokemonData } from "#system/pokemon-data";

export interface Tradable {
  id: number;
  name: string;
  level: number;
  isAlong: boolean;
  species: SpeciesView;
}

export function getSpeciesView(
  { gender, formIndex, shiny, variant }: PlayerPokemon | PokemonData,
  id: SpeciesId,
): SpeciesView {
  return { id, look: { female: gender === 1, formIndex, shiny, variant } };
}

/** Everybody who belongs to one of the two players, in the party or in the box. */
export function getTradables(session: PokelockeSessionData, ofPartner: boolean): Tradable[] {
  const along = globalScene.getPlayerParty().map(pokemon => ({
    id: pokemon.id,
    name: pokemon.getNameToRender(),
    level: pokemon.level,
    isAlong: true,
    species: getSpeciesView(pokemon, pokemon.species.speciesId),
  }));
  const boxed = session.livingBox.map(data => ({
    id: data.id,
    name: getSavedName(data),
    level: data.level,
    isAlong: false,
    species: getSpeciesView(data, data.species),
  }));
  return [...along, ...boxed].filter(pokemon => isPartners(pokemon, session) === ofPartner);
}

/** Who changes hands: first from whoever runs the game, then from the friend. */
function getSides({ by, gives, wants }: TradeOffer): [own: number | null, partners: number | null] {
  return by === "own" ? [gives, wants] : [wants, gives];
}

/** @returns What speaks against a trade, or `null` */
export function getTradeProblem(session: PokelockeSessionData, offer: TradeOffer): string | null {
  const sides = getSides(offer).map((id, side) => {
    const candidates = getTradables(session, side === 1);
    return { id, candidates, traded: candidates.find(pokemon => pokemon.id === id) };
  });
  if (sides.some(({ id, traded }) => id !== null && !traded)) {
    return "One of them is not there any more.";
  }
  for (const [side, { candidates, traded }] of sides.entries()) {
    const staying = candidates.filter(pokemon => pokemon.isAlong && pokemon !== traded).length;
    if (staying + (sides[1 - side].traded?.isAlong ? 1 : 0) === 0) {
      return "Both of you need somebody to fight with.";
    }
  }
  return null;
}

/** For example "Pidgey (Lv. 12) for Paras (Lv. 11)". */
export function describeOffer(session: PokelockeSessionData, { by, gives, wants }: TradeOffer): string {
  const describe = (id: number, ofPartner: boolean) => {
    const pokemon = getTradables(session, ofPartner).find(candidate => candidate.id === id);
    return pokemon ? `${pokemon.name} (Lv. ${pokemon.level})` : "somebody who left";
  };
  const isPartners = by === "partner";
  return `${describe(gives, isPartners)} ${wants === null ? "as a present" : `for ${describe(wants, !isPartners)}`}`;
}

/**
 * Let the Pokemon of an offer change hands. What they hold goes along with them.
 * Whoever has no room for somebody new finds them in the box.
 * @returns Whether it worked
 */
export function carryOutTrade(session: PokelockeSessionData, offer: TradeOffer): boolean {
  const { coop } = session;
  if (!coop || getTradeProblem(session, offer)) {
    return false;
  }
  const [own, partners] = getSides(offer);
  coop.partnerIds = [...coop.partnerIds.filter(id => id !== partners), ...(own === null ? [] : [own])];
  for (const [id, isFriends] of [
    [partners, false],
    [own, true],
  ] as const) {
    const pokemon = globalScene.getPlayerParty().find(member => member.id === id);
    if (pokemon && countAlong(session, isFriends) > COOP_PARTY_SIZE) {
      unequipPokelockeHeldItem(session, pokemon.id);
      depositPokemon(session, pokemon);
    }
  }
  return true;
}
