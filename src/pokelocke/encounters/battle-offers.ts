/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";
import { TrainerType } from "#enums/trainer-type";
import { type PokelockeFind, pickSupplies } from "#pokelocke/content/battle-finds";
import { getItemRarity, type ItemSource, rollItem } from "#pokelocke/content/item-odds";
import { ROUTE_TRAINERS, VETERAN_TRAINERS } from "#pokelocke/content/trainer-plan";
import { getAllBagItems } from "#pokelocke/items/bag";
import { createTrainer, getRouteLevel, trainerStep } from "#pokelocke/run/run-generator";
import type { PokelockeNodePlan, PokelockeStepPlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getHeldItemStock } from "#pokelocke/town/shop-inventory";

/** Trainers that the game has names and sprites for as a pair. An empty list of types means "anything". */
const DUOS: readonly { trainerType: TrainerType; types: readonly PokemonType[] }[] = [
  { trainerType: TrainerType.ACE_TRAINER, types: [] },
  { trainerType: TrainerType.VETERAN, types: [] },
  { trainerType: TrainerType.BREEDER, types: [] },
  { trainerType: TrainerType.BACKPACKER, types: [] },
  { trainerType: TrainerType.PSYCHIC, types: [PokemonType.PSYCHIC] },
  { trainerType: TrainerType.SCIENTIST, types: [PokemonType.ELECTRIC, PokemonType.POISON, PokemonType.STEEL] },
];

/** How many Pokemon somebody can have, by run stage: badges 0, 1-3, 4-5 and 6+. */
const TEAM_SIZES: readonly (readonly number[])[] = [
  [1, 2],
  [2, 3],
  [2, 3, 4],
  [3, 4, 5],
];
/** Chance, in percent, that the prize for one of the smallest teams is supplies. All others play for a held item. */
const SUPPLIES_CHANCE = 30;
/** The same that a team between the smallest and the largest plays for an item as good as that of a boss. */
const GOOD_ITEM_CHANCE = 50;

export type BattleOfferKind = "trainer" | "duo";

/**
 * The battle that is on offer at the end of a route, with its prize.
 * It follows from the seed and from what the player owns, so reloading does not change it.
 */
export function createBattleOffer(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  kind: BattleOfferKind,
): PokelockeStepPlan {
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-${kind}`);
  return {
    ...(kind === "duo" ? createDuo(picker, session, node) : createSolo(picker, session, node)),
    isOptional: true,
  };
}

/**
 * The same two trainers one by one, for two friends who split up. Each has a team that three Pokemon can beat.
 * @param pair - The battle against both at once, from {@linkcode createBattleOffer}, once they have introduced themselves
 * @param great - What there is to win against both at once
 */
export function createDuels(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  pair: PokelockeStepPlan,
  great: readonly PokelockeFind[],
): PokelockeStepPlan[] {
  const { badges } = session;
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-duels`);
  const { trainerType, nameKey, partnerNameKey } = pair.opponent!;
  const types = DUOS.find(duo => duo.trainerType === trainerType)?.types ?? [];
  const base = getRouteLevel(badges, node.position ?? 0) + 1;
  const taken: string[] = [];
  return (["own", "partner"] as const).map(duel => {
    const step = trainerStep(
      createTrainer(picker, {
        id: `${node.id}-duel-${duel}`,
        threatBand: "high",
        trainerType,
        types,
        levels: Array.from({ length: badges < 4 ? 2 : 3 }, (_, index) => Math.min(base + index, node.levelCap)),
        maxCost: 2 + Math.floor(badges / 2),
        heldItems: badges >= 2 ? 1 : 0,
        badges,
        minTotal: badges >= 5 ? 440 : 0,
      }),
    );
    const name = duel === "own" ? nameKey : partnerNameKey;
    Object.assign(step.opponent!, { female: duel === "partner", ...(name ? { nameKey: name } : {}) });
    const prize = pickLesserPrize(picker, session, great, taken);
    taken.push(prize.itemId);
    return { ...step, prize, duel, isOptional: true };
  });
}

function createDuo(picker: SeededPicker, session: PokelockeSessionData, node: PokelockeNodePlan): PokelockeStepPlan {
  const { badges } = session;
  const { trainerType, types } = picker.pick(DUOS);
  const base = node.levelCap - 4;
  const step = trainerStep(
    createTrainer(picker, {
      id: `${node.id}-duo`,
      threatBand: "veryHigh",
      trainerType,
      types,
      levels: badges < 4 ? [base, base, base + 1] : [base, base, base + 1, base + 1],
      maxCost: 3 + Math.floor(badges / 2),
      heldItems: 2,
      badges,
      minTotal: badges >= 5 ? 440 : 0,
      isPair: true,
    }),
  );
  return { ...step, prize: pickPrize(picker, session, "boss") };
}

function createSolo(picker: SeededPicker, session: PokelockeSessionData, node: PokelockeNodePlan): PokelockeStepPlan {
  const { badges } = session;
  const position = node.position ?? 0;
  const sizes = TEAM_SIZES[badges === 0 ? 0 : badges < 4 ? 1 : badges < 6 ? 2 : 3];
  // The further from town, the more chances there are at a large team, and with it at a good prize.
  const rank = Math.max(...Array.from({ length: position + 1 }, () => picker.nextInt(sizes.length)));
  const profile =
    badges >= 5 && picker.nextInt(2) === 0
      ? { trainerType: picker.pick(VETERAN_TRAINERS), types: [] }
      : picker.pick(ROUTE_TRAINERS);
  const base = getRouteLevel(badges, position) + 1;
  const step = trainerStep(
    createTrainer(picker, {
      id: `${node.id}-offer`,
      threatBand: "high",
      trainerType: profile.trainerType,
      types: profile.types,
      levels: Array.from({ length: sizes[rank] }, (_, index) => Math.min(base + Math.floor(index / 2), node.levelCap)),
      maxCost: 2 + Math.floor(badges / 2),
      heldItems: badges >= 5 ? 2 : badges >= 2 ? 1 : 0,
      badges,
      minTotal: badges >= 5 ? 440 : 0,
    }),
  );
  return { ...step, prize: pickSoloPrize(picker, session, rank / (sizes.length - 1)) };
}

/** @param size - How large the team is, from 0 for the smallest to 1 for the largest */
function pickSoloPrize(picker: SeededPicker, session: PokelockeSessionData, size: number) {
  if (size === 0 && picker.nextInt(100) < SUPPLIES_CHANCE) {
    return pickSupplies(picker, session.badges);
  }
  const isGood = size === 1 || (size > 0 && picker.nextInt(100) < GOOD_ITEM_CHANCE);
  return pickPrize(picker, session, isGood ? "boss" : "trainer");
}

/** Two held items for friends who stick together to pick one from. Neither is a common one, as long as there are others. */
export function pickGreatPrizes(picker: SeededPicker, session: PokelockeSessionData): PokelockeFind[] {
  const common = getHeldItemStock(true).filter(itemId => getItemRarity(itemId) === "common");
  const first = pickPrize(picker, session, "boss", common);
  const second = pickPrize(picker, session, "boss", [...common, first.itemId]);
  return first.itemId === second.itemId ? [first] : [first, second];
}

/** A held item for one of two friends who split up. It is easier to come by than any of the great ones. */
export function pickLesserPrize(
  picker: SeededPicker,
  session: PokelockeSessionData,
  great: readonly PokelockeFind[],
  taken: readonly string[],
): PokelockeFind {
  const limit = Math.max(1, Math.min(...great.map(({ itemId }) => rank(itemId))));
  const better = getHeldItemStock(true).filter(itemId => rank(itemId) >= limit);
  return pickPrize(picker, session, "trainer", [...better, ...taken]);
}

function rank(itemId: string): number {
  return ["common", "uncommon", "rare", "epic"].indexOf(getItemRarity(itemId));
}

/** A held item that the player does not have yet, or supplies in the unlikely case that there is none left. */
function pickPrize(
  picker: SeededPicker,
  session: PokelockeSessionData,
  source: ItemSource,
  except: readonly string[] = [],
): { itemId: string; quantity: number } {
  const owned = new Set([
    ...except,
    ...[...getAllBagItems(session), ...session.heldItemSlots].map(({ itemId }) => itemId),
  ]);
  const fresh = getHeldItemStock(true).filter(itemId => !owned.has(itemId));
  const itemId = rollItem(picker, fresh, source, session.badges);
  return itemId ? { itemId, quantity: 1 } : pickSupplies(picker, session.badges);
}
