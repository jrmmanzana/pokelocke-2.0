/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { SpeciesId } from "#enums/species-id";
import { rateStrength } from "#pokelocke/encounters/gift-pokemon";
import type { Impression } from "#pokelocke/encounters/lines";
import { getFirstStage, isLegendaryStarter } from "#pokelocke/rules/unlocks";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** They cannot attack before level 15, so nobody has to face the first routes with just one of them. */
const HELPLESS_STARTERS: readonly SpeciesId[] = [SpeciesId.MAGIKARP, SpeciesId.FEEBAS];
/** From here on, a species is clearly weaker or stronger than others. See {@linkcode rateStrength}. */
const WEAK = -0.7;
const STRONG = 1.6;

export function isHelpless(speciesId: SpeciesId): boolean {
  return HELPLESS_STARTERS.includes(speciesId);
}

/** What people make of a first Pokemon. They know what it is going to be, except when it cannot even attack. */
export function getImpression(speciesId: SpeciesId): Impression {
  if (isLegendaryStarter(speciesId)) {
    return "legendary";
  }
  const strength = rateStrength(speciesId);
  return isHelpless(speciesId) || strength <= WEAK ? "weak" : strength >= STRONG ? "strong" : "ordinary";
}

/** The Pokemon that the player started the run with, by the name that it has now. */
export function findFirstPokemon(session: PokelockeSessionData): {
  speciesId: SpeciesId;
  name: string;
  /** Nowhere to be found if it was traded for another one. */
  where: "party" | "away" | "dead" | "gone";
} {
  // The starter is recorded before any catch, and nobody can catch another one of its family.
  const speciesId = session.caughtFamilies[0];
  const isSame = (id: SpeciesId) => getFirstStage(id) === getFirstStage(speciesId);
  const member = globalScene.getPlayerParty().find(pokemon => isSame(pokemon.species.speciesId) && pokemon.hp > 0);
  const { favor, livingBox } = session;
  const away = [...livingBox, ...(favor?.pokemon ? [favor.pokemon] : [])].find(({ species }) => isSame(species));
  const isDead = session.deathBox.some(({ pokemon }) => isSame(pokemon.species));
  return {
    speciesId,
    name: member?.getNameToRender() ?? getPokemonSpecies(away?.species ?? speciesId).name,
    where: member ? "party" : away ? "away" : isDead ? "dead" : "gone",
  };
}
