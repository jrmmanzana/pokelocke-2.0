/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import type { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import { addPokelockeBagItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { getPokelockeItemLabel, MAX_MUSHROOMS, TERA_SHARDS, Z_CRYSTALS } from "#pokelocke/items/item-catalog";
import { canTakeZPower, getMegaStone, getShardType, hasEatenMushrooms } from "#pokelocke/items/power-items";
import { getFormsFor } from "#pokelocke/rules/battle-forms";
import { BATTLE_POWERS } from "#pokelocke/rules/battle-powers";
import type { BattlePowerId, PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getSavedName } from "#pokelocke/ui/format";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** Somebody in the party or in the box. */
interface Member {
  id: number;
  name: string;
  speciesId: SpeciesId;
  formKey: string;
  moveIds: MoveId[];
  isInParty: boolean;
}

function getMembers(session: PokelockeSessionData): Member[] {
  const party = globalScene.getPlayerParty().map(pokemon => ({
    id: pokemon.id,
    name: pokemon.getNameToRender(),
    speciesId: pokemon.species.speciesId,
    formKey: pokemon.getFormKey(),
    moveIds: pokemon.moveset.map(({ moveId }) => moveId),
    isInParty: true,
  }));
  const box = session.livingBox.map(data => ({
    id: data.id,
    name: getSavedName(data),
    speciesId: data.species,
    formKey: getPokemonSpecies(data.species).forms.at(data.formIndex)?.formKey ?? "",
    moveIds: data.moveset.map(({ moveId }) => moveId),
    isInParty: false,
  }));
  return [...party, ...box];
}

/** What a power needs to work for a Pokemon the way it is now. Any Tera Shard will do, so those are not listed. */
function getItemsFor(session: PokelockeSessionData, power: BattlePowerId, member: Member): string[] {
  const { id, speciesId, formKey, moveIds } = member;
  switch (power) {
    case "mega":
      return getFormsFor(speciesId, formKey, "mega").map(getMegaStone);
    case "dynamax":
      return getFormsFor(speciesId, formKey, "dynamax").length > 0 && !hasEatenMushrooms(session, id)
        ? [MAX_MUSHROOMS]
        : [];
    case "zmove": {
      const attacks = moveIds.map(moveId => allMoves[moveId]).filter(canTakeZPower);
      return [...new Set(attacks.map(({ type }) => Z_CRYSTALS.get(type)))].filter(itemId => itemId !== undefined);
    }
    case "tera":
      return [];
  }
}

/**
 * The items that somebody in the party or the box could use with the powers of this run, one list for each power.
 * Includes what the player has already, so that a shop's stock does not change with a purchase.
 */
export function getUsefulPowerItems(session: PokelockeSessionData): string[][] {
  const members = getMembers(session);
  return (session.battlePowers ?? []).map(power =>
    power === "tera"
      ? [...TERA_SHARDS.values()]
      : [...new Set(members.flatMap(member => getItemsFor(session, power, member)))].sort(),
  );
}

/** Whether another one of these would be of any use. */
export function isPowerItemMissing(session: PokelockeSessionData, itemId: string): boolean {
  const quantity = getPokelockeBagQuantity(session, itemId);
  if (itemId === MAX_MUSHROOMS) {
    return quantity < getMembers(session).filter(member => getItemsFor(session, "dynamax", member).length > 0).length;
  }
  return getShardType(itemId) !== undefined || quantity === 0;
}

export function getMissingPowerItems(session: PokelockeSessionData): string[] {
  return getUsefulPowerItems(session)
    .flat()
    .filter(itemId => isPowerItemMissing(session, itemId));
}

export interface PowerGift {
  power: BattlePowerId;
  itemId: string;
}

/**
 * Hand over the one item that every power comes with, so that it works right away.
 * If nobody can use the power, as in older runs, the item comes once somebody can.
 */
export function grantPowerItems(session: PokelockeSessionData): PowerGift[] {
  session.powerGifts ??= [];
  const { battlePowers = [], powerGifts, runSeed } = session;
  const gifts: PowerGift[] = [];
  for (const power of battlePowers) {
    const itemId = powerGifts.includes(power)
      ? null
      : pickGift(session, power, new SeededPicker(`${runSeed}-gift-${power}`));
    if (itemId) {
      powerGifts.push(power);
      addPokelockeBagItem(session, itemId, 1);
      gifts.push({ power, itemId });
    }
  }
  return gifts;
}

function pickGift(session: PokelockeSessionData, power: BattlePowerId, picker: SeededPicker): string | null {
  if (power === "tera") {
    return picker.pick([...TERA_SHARDS.values()]);
  }
  const candidates = getMembers(session)
    .map(member => ({ member, items: getItemsFor(session, power, member) }))
    .filter(({ items }) => items.length > 0);
  // Whoever is in the party can put it to use in the very next battle.
  const inParty = candidates.filter(({ member }) => member.isInParty);
  const pool = inParty.length > 0 ? inParty : candidates;
  return pool.length > 0 ? picker.pick(picker.pick(pool).items) : null;
}

/** For example "Lets Charizard Mega Evolve." */
export function describePowerItem(session: PokelockeSessionData, itemId: string): string {
  const shardType = getShardType(itemId);
  if (shardType !== undefined) {
    return "Changes the Tera Type of one Pokemon. Use it from your bag in town.";
  }
  const getUsers = (power: BattlePowerId) => {
    const users = getMembers(session).filter(member => getItemsFor(session, power, member).includes(itemId));
    return users.map(({ name, isInParty }) => (isInParty ? name : `${name} (in the box)`)).join(", ");
  };
  if (itemId === MAX_MUSHROOMS) {
    return `Lets one Pokemon Gigantamax. Use it from your bag in town. For: ${getUsers("dynamax") || "nobody right now"}.`;
  }
  if ([...Z_CRYSTALS.values()].includes(itemId)) {
    return `Keep it in your bag to turn attacks of its type into Z-Moves. For: ${getUsers("zmove") || "nobody right now"}.`;
  }
  return `Keep it in your bag to Mega Evolve. For: ${getUsers("mega") || "nobody right now"}.`;
}

/** What to tell the player about a new power and what came with it. */
export function describePowerGift(session: PokelockeSessionData, { power, itemId }: PowerGift): string {
  const { label, description } = BATTLE_POWERS[power];
  return `The ${label} came with an item: ${getPokelockeItemLabel(itemId)}!$${description}$${describePowerItem(session, itemId)}`;
}
