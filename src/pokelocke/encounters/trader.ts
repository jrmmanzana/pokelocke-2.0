/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities } from "#data/data-lists";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { getFinalForm } from "#pokelocke/content/species-pools";
import { decideAsOwner } from "#pokelocke/coop/deciding";
import { isPartners } from "#pokelocke/coop/owners";
import { evolveTo, getGiftPool, joinTeam } from "#pokelocke/encounters/gift-pokemon";
import { unequipPokelockeHeldItem } from "#pokelocke/items/bag";
import { sendAway } from "#pokelocke/run/living-box";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";
import type { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { getTypeName } from "#pokelocke/ui/menu";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** How much weaker or stronger the last evolution on offer can be, by base stat total. */
const RANGE = { below: 20, above: 60 };

export interface Trade {
  wanted: PlayerPokemon;
  offered: SpeciesId;
}

/** Somebody in the party against something new that is about as strong. */
export function pickTrade(picker: SeededPicker, session: PokelockeSessionData): Trade | null {
  const party = globalScene.getPlayerParty();
  const pool = getGiftPool(session.caughtFamilies);
  for (const wanted of picker.pickUnique(party, party.length)) {
    const total = getFinalForm(wanted.species.speciesId).baseTotal;
    const matches = pool.filter(speciesId => {
      const difference = getFinalForm(speciesId).baseTotal - total;
      return difference >= -RANGE.below && difference <= RANGE.above;
    });
    if (matches.length > 0) {
      return { wanted, offered: evolveTo(picker.pick(matches), wanted.level) };
    }
  }
  return null;
}

export async function meetTrader(
  session: PokelockeSessionData,
  screen: EncounterScreen,
  picker: SeededPicker,
): Promise<void> {
  const trade = pickTrade(picker, session);
  if (!trade) {
    return screen.talk("I was hoping to trade, but you have nothing that I am looking for.");
  }
  const { wanted, offered } = trade;
  const { level } = wanted;
  const name = wanted.getNameToRender();
  const species = getPokemonSpecies(offered);
  const newName = species.getName();
  await screen.talk(`I have always wanted a ${wanted.species.getName()}! Would you trade ${name} for my ${newName}?`);
  const types = [species.type1, species.type2].filter(type => type !== null).map(getTypeName);
  const { name: ability, description } = allAbilities[species.ability1];
  // Nobody gives away a Pokemon of somebody else.
  const isFriends = isPartners(wanted, session);
  const isAccepted = await decideAsOwner(screen, isFriends, "What do you say?", [
    {
      label: `${newName} for ${name}`,
      value: true,
      species: offered,
      description: `${newName}, Lv. ${level}: ${types.join("/")} type, with ${ability}. ${description}`,
    },
    { label: "No, thanks", value: false },
  ]);
  if (!isAccepted) {
    return screen.talk("I would not give it away either, to be honest.");
  }
  const party = globalScene.getPlayerParty();
  const index = party.indexOf(wanted);
  unequipPokelockeHeldItem(session, wanted.id);
  sendAway(wanted);
  const { pokemon } = await joinTeam(session, offered, level, isFriends);
  // It takes the place of the one that left.
  party.splice(party.indexOf(pokemon), 1);
  party.splice(index, 0, pokemon);
  screen.syncTeam();
  globalScene.playSound("item_fanfare");
  await screen.talk(`${name} is off to a new home. Take good care of ${newName}!`);
}
