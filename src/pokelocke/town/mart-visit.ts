/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import type { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import type { PlayerPokemon } from "#field/pokemon";
import { isUpToFriend } from "#pokelocke/coop/owners";
import { earnAlone } from "#pokelocke/coop/purse";
import { getPokelockeBagQuantity, getPokelockeHeldItemSlot, unequipPokelockeHeldItem } from "#pokelocke/items/bag";
import { describeEvolutions, getUsefulEvolutionItems } from "#pokelocke/items/evolution-items";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { addTaughtMove, type ForgottenMove, getForgottenMoves, getSpareMoves } from "#pokelocke/rules/move-pool";
import {
  countPowerItem,
  describePowerItem,
  getUsefulPowerItems,
  isPowerItemMissing,
} from "#pokelocke/rules/power-gifts";
import type { PokelockeSessionData, PokelockeTmOffer } from "#pokelocke/run/run-state";
import { offerEvolution, pickPartyMember, usePowerItem } from "#pokelocke/town/bag-visit";
import { openMoves } from "#pokelocke/town/pc-visit";
import { buyPokelockeItem, getMartStock, getSellPrice, sellPokelockeItem } from "#pokelocke/town/shop-inventory";
import { getTownShop, type ShopSpecial, type TownShop } from "#pokelocke/town/town-shop";
import { countStock, describeStock, getTmKey, isSoldOut, takeOffShelf } from "#pokelocke/town/town-stock";
import { hasTownUpgrade, TOWN_UPGRADES, type TownUpgradeId } from "#pokelocke/town/town-upgrades";
import type { TownVisitResult } from "#pokelocke/town/town-visit";
import { getArrivalBadges, getTownId, getTownName } from "#pokelocke/town/towns";
import { formatPrice } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";
import { type ListEntry, ListScreen, type ListTab } from "#pokelocke/ui/list-screen";
import { getTypeName, say } from "#pokelocke/ui/menu";
import { QuantityScreen } from "#pokelocke/ui/quantity-screen";

/** Moves that are learned later cost more. */
export function getReminderPrice(level: number): number {
  if (level < 20) {
    return 500;
  }
  return level < 35 ? 1000 : 2000;
}

const SOLD_OUT = "That is sold out. The shop in the next town has its own.";
const TOO_LATE = "Your friend was faster. That was the last one!";

type Purchase = () => Promise<TownVisitResult>;

export async function visitMart(session: PokelockeSessionData): Promise<TownVisitResult> {
  const shop = getTownShop(
    session,
    globalScene.gameData.pokelocke,
    getUsefulEvolutionItems(session),
    getUsefulPowerItems(session),
  );
  session.progress.seenShopNodeId = getTownId(session);
  const special = (name: ShopSpecial) => ({ isNew: shop.special === name });
  const screen = new ListScreen<Purchase>({
    name: "mart",
    title: `${getTownName(session)} ${shop.isMall ? "Mall" : "Mart"}`,
    status: () => formatPrice(globalScene.money),
    art: shop.isMall ? "pokelocke_mall" : "pokelocke_mart",
    color: shop.isMall ? 0x702858 : 0x204880,
    tabs: [
      createItemTab(session, "Supplies", "pb", () => getMartStock(getArrivalBadges(session))),
      whenOpen(shop.heldItems.length > 0, "held-item-shop", {
        ...createItemTab(session, "Held items", "leftovers", () => shop.heldItems),
        ...special("heldItems"),
      }),
      whenOpen(shop.tms.length > 0, "tm-shop", { ...createTmTab(session, shop.tms), ...special("tms") }),
      {
        ...createSpecialTab(session, shop),
        isNew: !shop.isMall && shop.evolutionItems.length + shop.powerItems.length > 0,
      },
      whenOpen(shop.hasReminder, "move-relearner", createReminderTab(session)),
      createSellTab(session),
    ],
  });

  while (true) {
    const purchase = await screen.ask();
    if (!purchase || (await purchase()) === "left") {
      screen.close();
      return purchase ? "left" : "stay";
    }
  }
}

/** Show a counter that is closed in this town as well, with what it takes to open it everywhere. */
function whenOpen(isOpen: boolean, upgrade: TownUpgradeId, tab: ListTab<Purchase>): ListTab<Purchase> {
  if (isOpen) {
    return tab;
  }
  const { milestone } = TOWN_UPGRADES[upgrade];
  return {
    ...tab,
    entries: () => [],
    empty: hasTownUpgrade(globalScene.gameData.pokelocke, upgrade)
      ? "This shop does not have it yet, but the one in the next town will."
      : `Closed today. Malls always have this counter, and every Pokemart will once you ${milestone}.`,
  };
}

function createItemTab(
  session: PokelockeSessionData,
  name: string,
  icon: string,
  getStock: () => string[],
): ListTab<Purchase> {
  return {
    name,
    icon,
    empty: "Sold out.",
    entries: () =>
      getStock().map<ListEntry<Purchase>>(itemId => {
        const item = getPokelockeItemDefinition(itemId)!;
        const isGone = isSoldOut(session, itemId);
        return {
          label: item.label,
          detail: isGone ? "Sold out" : formatPrice(item.price),
          description: `${item.description} ${isGone ? "" : `${describeStock(session, itemId)} `}You have ${getPokelockeBagQuantity(session, itemId)}.`,
          icon: getItemFrame(itemId),
          dimmed: isGone || globalScene.money < item.price,
          value: () => buyItem(session, getStock(), itemId),
        };
      }),
  };
}

async function buyItem(
  session: PokelockeSessionData,
  stock: readonly string[],
  itemId: string,
): Promise<TownVisitResult> {
  const item = getPokelockeItemDefinition(itemId)!;
  if (isSoldOut(session, itemId)) {
    await say(SOLD_OUT);
    return "stay";
  }
  if (!(await canAfford(item.price))) {
    return "stay";
  }
  const affordable = Math.floor(globalScene.money / item.price);
  const popup = new QuantityScreen({
    label: item.label,
    icon: getItemFrame(itemId),
    price: item.price,
    max: Math.min(affordable, countStock(session, itemId)),
    action: "Buy",
  });
  const wanted = await popup.ask();
  popup.close();
  // A friend may have bought some of them in the meantime.
  const quantity = Math.min(wanted, countStock(session, itemId));
  if (wanted > 0 && quantity === 0) {
    await say(TOO_LATE);
    return "stay";
  }
  takeOffShelf(session, itemId, quantity);
  for (let i = 0; i < quantity; i++) {
    const result = buyPokelockeItem(session, globalScene.money, stock, itemId);
    if (result.success) {
      globalScene.money = result.newMoney;
    }
  }
  if (quantity > 0) {
    globalScene.playSound("se/buy");
  }
  return "stay";
}

/** Everything in the bag and in the hands of the party, starting with what pays best. */
function createSellTab(session: PokelockeSessionData): ListTab<Purchase> {
  const createEntry = (itemId: string, quantity: number, holder?: PlayerPokemon): ListEntry<Purchase> => {
    const { label, description } = getPokelockeItemDefinition(itemId)!;
    const price = getSellPrice(itemId);
    return {
      label: holder ? `${label} (${holder.getNameToRender()})` : `${label} x${quantity}`,
      detail: price > 0 ? formatPrice(price) : "Not for sale",
      description: `${description}${holder ? ` ${holder.getNameToRender()} is holding it.` : ""}`,
      icon: getItemFrame(itemId),
      dimmed: price === 0,
      value: () => sellItem(session, itemId, quantity, holder),
    };
  };
  return {
    name: "Sell",
    icon: "nugget",
    isButton: true,
    empty: "You have nothing to sell.",
    entries: () => {
      const inBag = session.bag
        .filter(({ itemId }) => getPokelockeItemDefinition(itemId))
        .map(({ itemId, quantity }) => ({ itemId, quantity, holder: undefined }));
      const held = globalScene.getPlayerParty().flatMap(holder => {
        const slot = isUpToFriend(holder) ? null : getPokelockeHeldItemSlot(session, holder.id);
        return slot ? [{ itemId: slot.itemId, quantity: 1, holder }] : [];
      });
      return [...inBag, ...held]
        .sort((a, b) => getSellPrice(b.itemId) - getSellPrice(a.itemId))
        .map(({ itemId, quantity, holder }) => createEntry(itemId, quantity, holder));
    },
  };
}

async function sellItem(
  session: PokelockeSessionData,
  itemId: string,
  available: number,
  holder?: PlayerPokemon,
): Promise<TownVisitResult> {
  const { label } = getPokelockeItemDefinition(itemId)!;
  const price = getSellPrice(itemId);
  if (price === 0) {
    await say(`The ${label} is one of a kind. The shop cannot take it.`);
    return "stay";
  }
  const popup = new QuantityScreen({ label, icon: getItemFrame(itemId), price, max: available, action: "Sell" });
  const quantity = await popup.ask();
  popup.close();
  if (quantity > 0) {
    if (holder) {
      unequipPokelockeHeldItem(session, holder.id);
    }
    earnAlone(sellPokelockeItem(session, itemId, quantity));
    globalScene.playSound("se/buy");
  }
  return "stay";
}

function createTmTab(session: PokelockeSessionData, offers: readonly PokelockeTmOffer[]): ListTab<Purchase> {
  return {
    name: "TMs",
    icon: "tm_normal",
    empty: "Sold out.",
    entries: () =>
      offers
        .filter(({ moveId }) => !isSoldOut(session, getTmKey(moveId)))
        .map(({ moveId, price }) => {
          const move = allMoves[moveId];
          const students = globalScene
            .getPlayerParty()
            .filter(pokemon => canLearnTm(pokemon, moveId) && !isUpToFriend(pokemon));
          const names = students.map(pokemon => pokemon.getNameToRender()).join(", ");
          return {
            label: move.name,
            detail: formatPrice(price),
            description: `${getTypeName(move.type)}, ${move.power > 0 ? `power ${move.power}` : "no damage"}. Only one left! For: ${names || "nobody in your party"}.`,
            icon: `tm_${PokemonType[move.type].toLowerCase()}`,
            dimmed: students.length === 0 || globalScene.money < price,
            value: () =>
              teach(session, moveId, price, `Teach ${move.name} to whom?`, pokemon => canLearnTm(pokemon, moveId)),
          };
        }),
  };
}

export function canLearnTm(pokemon: PlayerPokemon, moveId: MoveId): boolean {
  return (
    pokemon.compatibleTms.includes(moveId)
    && !pokemon.moveset.some(move => move.moveId === moveId)
    && !getSpareMoves(pokemon).includes(moveId)
  );
}

async function teach(
  session: PokelockeSessionData,
  moveId: MoveId,
  cost: number,
  prompt: string,
  canLearn: (pokemon: PlayerPokemon) => boolean,
): Promise<TownVisitResult> {
  if (!(await canAfford(cost))) {
    return "stay";
  }
  const pokemon = await pickPartyMember(prompt, canLearn);
  if (pokemon === "nobody") {
    await say(`Nobody in your party can learn ${allMoves[moveId].name}.`);
  } else if (pokemon && isSoldOut(session, getTmKey(moveId))) {
    await say(TOO_LATE);
  } else if (pokemon) {
    takeOffShelf(session, getTmKey(moveId));
    pay(cost);
    addTaughtMove(pokemon, moveId);
    await openMoves(session, pokemon, [moveId]);
  }
  return "stay";
}

/** The party, with the moves of whoever was clicked listed below them. */
function createReminderTab(session: PokelockeSessionData): ListTab<Purchase> {
  const expanded = new Set<number>();
  return {
    name: "Reminder",
    icon: "big_mushroom",
    empty: "Nobody in your party has forgotten a move.",
    entries: () =>
      globalScene.getPlayerParty().flatMap(pokemon => {
        if (isUpToFriend(pokemon)) {
          return [];
        }
        const moves = getForgottenMoves(pokemon);
        const isExpanded = moves.length > 0 && expanded.has(pokemon.id);
        return [
          createReminderHeading(pokemon, moves, isExpanded, () => {
            if (!expanded.delete(pokemon.id)) {
              expanded.add(pokemon.id);
            }
          }),
          ...(isExpanded ? moves.map(move => createReminderOffer(session, pokemon, move)) : []),
        ];
      }),
  };
}

function getReminderSpecies(pokemon: PlayerPokemon): NonNullable<ListEntry<Purchase>["species"]> {
  const { species, formIndex, shiny, variant } = pokemon;
  return { id: species.speciesId, look: { formIndex, shiny, variant } };
}

/** Greyed out while there is nothing that the Pokemon can be reminded of. */
function createReminderHeading(
  pokemon: PlayerPokemon,
  moves: readonly ForgottenMove[],
  isExpanded: boolean,
  toggle: () => void,
): ListEntry<Purchase> {
  const name = pokemon.getNameToRender();
  const ready = moves.filter(({ level }) => pokemon.level >= level).length;
  const hint = isExpanded ? "Click to close the list." : "Click to see them.";
  const locked = `The first move for ${name} comes at Lv. ${moves[0]?.level}. ${hint}`;
  return {
    label: name,
    detail:
      ready > 0 ? `${ready} ${ready === 1 ? "move" : "moves"}` : moves.length > 0 ? `Lv. ${moves[0].level}` : "None",
    description:
      moves.length === 0
        ? `${name} has no forgotten moves.`
        : ready > 0
          ? `${name} can be reminded of ${ready} ${ready === 1 ? "move" : "moves"}. ${hint}`
          : locked,
    species: getReminderSpecies(pokemon),
    dimmed: ready === 0,
    ...(moves.length > 0 ? { isExpanded } : {}),
    value: async () => {
      if (moves.length > 0) {
        toggle();
      }
      return "stay";
    },
  };
}

function createReminderOffer(
  session: PokelockeSessionData,
  pokemon: PlayerPokemon,
  { moveId, level }: ForgottenMove,
): ListEntry<Purchase> {
  const price = getReminderPrice(level);
  const name = pokemon.getNameToRender();
  const move = allMoves[moveId];
  const isReady = pokemon.level >= level;
  return {
    label: move.name,
    detail: isReady ? formatPrice(price) : `Lv. ${level}`,
    description: `${isReady ? `Remind ${name} of a move from before you met.` : `${name} can have this from Lv. ${level}.`} ${move.effect}`,
    species: getReminderSpecies(pokemon),
    isNested: true,
    dimmed: !isReady || globalScene.money < price,
    value: async () => {
      if (!isReady) {
        await say(`${name} has to reach Lv. ${level} before it can handle ${move.name}.`);
      } else if (await canAfford(price)) {
        pay(price);
        addTaughtMove(pokemon, moveId);
        await openMoves(session, pokemon, [moveId]);
      }
      return "stay";
    },
  };
}

/** What is only there for the Pokemon and the battle powers that the player has. */
function createSpecialTab(session: PokelockeSessionData, { evolutionItems, powerItems }: TownShop): ListTab<Purchase> {
  return {
    name: "Special",
    icon: "water_stone",
    empty: "Nothing for your team today. Any shop may have evolution items or items for your powers. Malls always do.",
    entries: () => {
      const useful = getUsefulEvolutionItems(session);
      const createEntry =
        (
          describe: (itemId: string) => string,
          buy: (itemId: string) => Promise<TownVisitResult>,
          count = (itemId: string) => getPokelockeBagQuantity(session, itemId),
        ) =>
        (itemId: string): ListEntry<Purchase> => {
          const { label, price } = getPokelockeItemDefinition(itemId)!;
          return {
            label,
            detail: formatPrice(price),
            description: `${describe(itemId)} ${describeStock(session, itemId)} You have ${count(itemId)}.`,
            icon: getItemFrame(itemId),
            dimmed: globalScene.money < price,
            value: () => buy(itemId),
          };
        };
      return [
        ...evolutionItems
          .filter(itemId => useful.includes(itemId) && !isSoldOut(session, itemId))
          .map(createEntry(describeEvolutions, itemId => buyEvolutionItem(session, evolutionItems, itemId))),
        ...powerItems
          .filter(itemId => isPowerItemMissing(session, itemId) && !isSoldOut(session, itemId))
          .map(
            createEntry(
              itemId => describePowerItem(session, itemId),
              itemId => buyPowerItem(session, powerItems, itemId),
              itemId => countPowerItem(session, itemId),
            ),
          ),
      ];
    },
  };
}

async function buyEvolutionItem(
  session: PokelockeSessionData,
  stock: readonly string[],
  itemId: string,
): Promise<TownVisitResult> {
  if (!(await canAfford(getPokelockeItemDefinition(itemId)!.price))) {
    return "stay";
  }
  const result = buyPokelockeItem(session, globalScene.money, stock, itemId);
  if (result.success) {
    takeOffShelf(session, itemId);
    pay(result.item.price);
  }
  return (await offerEvolution(session, itemId)) ? "left" : "stay";
}

async function buyPowerItem(
  session: PokelockeSessionData,
  stock: readonly string[],
  itemId: string,
): Promise<TownVisitResult> {
  if (!(await canAfford(getPokelockeItemDefinition(itemId)!.price))) {
    return "stay";
  }
  const result = buyPokelockeItem(session, globalScene.money, stock, itemId);
  if (result.success) {
    takeOffShelf(session, itemId);
    pay(result.item.price);
    await usePowerItem(session, itemId);
  }
  return "stay";
}

async function canAfford(cost: number): Promise<boolean> {
  if (globalScene.money >= cost) {
    return true;
  }
  await say(`That costs ${formatPrice(cost)}, which is more than you have.`);
  return false;
}

function pay(cost: number): void {
  globalScene.money -= cost;
  globalScene.playSound("se/buy");
}
