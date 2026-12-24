/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { initMoveAnim, loadMoveAnimAssets } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import { SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import type { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { type CoopHost, getCoopHost } from "#pokelocke/coop/coop-host";
import { COOP_PARTY_SIZE, hasCoopRoom, isPartners } from "#pokelocke/coop/owners";
import { getAmounts, getPartnerMoney, payAsPartner, sendMoney } from "#pokelocke/coop/purse";
import { getTmKey, isSoldOut, takeOffShelf } from "#pokelocke/coop/shared-stock";
import { carryOutTrade, describeOffer, getSpeciesView, getTradables, getTradeProblem } from "#pokelocke/coop/trade";
import { canUseAbilityCapsule, useAbilityCapsule } from "#pokelocke/items/ability-capsule";
import {
  addPokelockeBagItem,
  asPartner,
  equipPokelockeHeldItem,
  getPokelockeBagQuantity,
  getPokelockeHeldItemSlot,
  handOver,
  unequipPokelockeHeldItem,
} from "#pokelocke/items/bag";
import { getItemEvolution, getUsefulEvolutionItems, useEvolutionItem } from "#pokelocke/items/evolution-items";
import {
  getPokelockeItemDefinition,
  getPokelockeItemLabel,
  MAX_MUSHROOMS,
  type PokelockeItemCategory,
} from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import {
  canUseTeraShard,
  getShardType,
  hasEatenMushrooms,
  useMaxMushrooms,
  useTeraShard,
} from "#pokelocke/items/power-items";
import type { MenuEntry, MenuTab } from "#pokelocke/pvp/protocol";
import { getFormsFor } from "#pokelocke/rules/battle-forms";
import {
  addTaughtMove,
  clearNewMoves,
  getForgottenMoves,
  getNewMoves,
  getSpareMoves,
} from "#pokelocke/rules/move-pool";
import { canMakeUseOf, getUsefulPowerItems, isPowerItemMissing } from "#pokelocke/rules/power-gifts";
import { withdrawPokemon } from "#pokelocke/run/living-box";
import type { PokelockeSessionData, TradeOffer } from "#pokelocke/run/run-state";
import { canLearnTm, getReminderPrice } from "#pokelocke/town/mart-visit";
import { deposit, getCoopProblem, swapWithBox } from "#pokelocke/town/pc-visit";
import { getMartStock, getSellPrice, sellPokelockeItem } from "#pokelocke/town/shop-inventory";
import { getTownShop, type TownShop } from "#pokelocke/town/town-shop";
import { formatPrice, getSavedName } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";
import { confirmChoice, getTypeName } from "#pokelocke/ui/menu";
import type { PokelockeScreenUiHandler } from "#ui/pokelocke-screen-ui-handler";

interface Entry<T> extends MenuEntry {
  value: T;
}

interface Tab<T> extends Omit<MenuTab, "entries"> {
  entries: Entry<T>[];
}

/** Pockets of the bag that the friend can use in town. Towns heal, and balls are for battle. */
const USABLE: readonly PokelockeItemCategory[] = ["heldItem", "evolution", "special", "power"];
/** The same on the road, where they can catch their breath. */
const USABLE_ON_THE_ROAD: readonly PokelockeItemCategory[] = ["medicine", "heldItem"];
/** How long the other player waits before they can go on without the friend. */
const PATIENCE_MS = 10_000;

/** What the friend can start from the first menu. */
type Errand = (() => Promise<void>) | "ready";

/** The town of the friend, who goes through menus on their own screen while the other player walks around. */
class PartnerTown {
  private cancel: (() => void) | null = null;
  private isOver = false;
  private isStale = false;
  private tab = 0;
  private cursor = 0;
  private isAtStart = false;

  constructor(
    public readonly session: PokelockeSessionData,
    private readonly host: CoopHost,
    /** Whether this is only a short rest between battles. */
    private readonly isOnTheRoad = false,
  ) {
    this.setReady(false);
    void this.run();
  }

  /** The run with the bag of the friend. */
  private get partners(): PokelockeSessionData {
    return asPartner(this.session);
  }

  public close(): void {
    this.isOver = true;
    this.cancel?.();
  }

  public get isOpen(): boolean {
    return !this.isOver;
  }

  /** Whether the friend could do anything on the road, so that nobody waits for them if not. */
  public static isKitUseful(session: PokelockeSessionData): boolean {
    const party = globalScene.getPlayerParty();
    return asPartner(session).bag.some(({ itemId }) =>
      getPokelockeItemDefinition(itemId)?.category === "heldItem"
        ? // Swapping one item for another can wait until the next town.
          party.some(
            pokemon =>
              isPartners(pokemon, session)
              && !getPokelockeHeldItemSlot(session, pokemon.id)
              && canMakeUseOf(session, itemId, pokemon),
          )
        : party.some(pokemon => canUseMedicine(itemId, pokemon)),
    );
  }

  /** Show the first menu again, because the other player changed something. */
  public renew(): void {
    this.isStale = true;
    this.cancel?.();
  }

  /** Show what the other player did, unless the friend is in the middle of something. They see it afterwards. */
  public show(): void {
    if (this.isAtStart) {
      this.renew();
    }
  }

  private setReady(isReady: boolean): void {
    this.session.coop!.isPartnerReady = isReady;
    redrawTown();
  }

  private async run(): Promise<void> {
    while (!this.isOver) {
      this.isStale = false;
      this.isAtStart = true;
      const errand = await this.pick<Errand>(
        this.isOnTheRoad ? "Catch your breath" : "Your side of town",
        this.createTabs(),
        true,
      );
      this.isAtStart = false;
      if (errand === "ready") {
        this.setReady(!this.session.coop!.isPartnerReady);
      } else if (errand) {
        // Whoever still has something to do is not ready.
        this.setReady(false);
        await errand();
      } else if (!this.isStale) {
        // Nobody called for a new menu, so the room is gone.
        this.isOver = true;
      }
    }
  }

  /** @returns What the friend picked, or `null` if they went back or the menu was called off */
  private async pick<T>(title: string, tabs: Tab<T>[], isRoot = false, about?: PlayerPokemon): Promise<T | null> {
    if (this.isOver || (this.isStale && !isRoot)) {
      return null;
    }
    const { choice, cancel } = this.host.openMenu({
      title,
      isRoot,
      ...(about ? { portrait: getSpeciesView(about, about.species.speciesId) } : {}),
      tab: isRoot ? this.tab : 0,
      cursor: isRoot ? this.cursor : 0,
      status: formatPrice(getPartnerMoney(this.session)),
      tabs: tabs.map(tab => ({ ...tab, entries: tab.entries.map(({ value: _, ...entry }) => entry) })),
    });
    this.cancel = cancel;
    const answer = await choice;
    this.cancel = null;
    if (answer?.kind !== "entry" || answer.index === null || !(await this.isInTown())) {
      return null;
    }
    if (isRoot) {
      this.tab = answer.tab;
      this.cursor = answer.index;
    }
    return tabs[answer.tab].entries[answer.index].value;
  }

  private pickFrom<T>(
    title: string,
    entries: Entry<T>[],
    empty = "Nothing here.",
    about?: PlayerPokemon,
  ): Promise<T | null> {
    return this.pick(title, [{ name: "", icon: getItemFrame("poke-ball"), empty, entries }], false, about);
  }

  /** Nobody may change places while somebody trains or evolves, because that goes by their place in the party. */
  private async isInTown(): Promise<boolean> {
    const phaseName = this.isOnTheRoad ? "PokelockeTransitionPhase" : "PokelockeTownPhase";
    while (!this.isOver && globalScene.phaseManager.getCurrentPhase()?.phaseName !== phaseName) {
      await new Promise(resolve => window.setTimeout(resolve, 100));
    }
    return !this.isOver;
  }

  // #region Menus

  private getTeam(): PlayerPokemon[] {
    return globalScene.getPlayerParty().filter(pokemon => isPartners(pokemon, this.session));
  }

  private createTabs(): Tab<Errand>[] {
    const { session } = this;
    const { isPartnerReady } = session.coop!;
    const usable = this.isOnTheRoad ? USABLE_ON_THE_ROAD : USABLE;
    const bag: Tab<Errand> = {
      name: "Bag",
      icon: getItemFrame("leftovers"),
      empty: "There is nothing to use in your bag.",
      entries: this.partners.bag
        .filter(({ itemId }) => usable.includes(getPokelockeItemDefinition(itemId)?.category ?? "medicine"))
        .map(({ itemId, quantity }) => ({
          ...describeItem(itemId),
          detail: `x${quantity}`,
          value: () => this.useItem(itemId),
        })),
    };
    const team: Tab<Errand> = {
      name: "Your team",
      icon: getItemFrame("poke-ball"),
      empty: "",
      entries: [
        ...this.getTeam().map(pokemon => ({
          ...this.describe(pokemon),
          value: () => this.manageMember(pokemon),
        })),
        {
          label: isPartnerReady ? "Wait, not yet!" : "Ready to head out",
          icon: getItemFrame("rare-candy"),
          ...(isPartnerReady ? { detail: "Ready" } : {}),
          description: isPartnerReady
            ? "Your friend knows that you are ready. Pick this if you still have something to do."
            : "Let your friend know that you are done here.",
          value: "ready",
        },
      ],
    };
    if (this.isOnTheRoad) {
      return [team, bag];
    }
    return [
      team,
      {
        name: "Your box",
        icon: getItemFrame("great-ball"),
        empty: "Your box is empty.",
        entries: session.livingBox
          .filter(boxed => isPartners(boxed, session))
          .map(boxed => ({
            label: getSavedName(boxed),
            detail: `Lv. ${boxed.level}`,
            description: hasCoopRoom(session, true) ? "Take it along." : "Take it along instead of somebody else.",
            species: getSpeciesView(boxed, boxed.species),
            value: () => this.takeAlong(boxed.id),
          })),
      },
      bag,
      {
        name: "Shop",
        icon: getItemFrame("nugget"),
        empty: "Sold out.",
        entries: this.createShop(),
      },
      {
        name: "Your friend",
        icon: getItemFrame("linking-cord"),
        empty: "",
        entries: this.createDeals(),
      },
    ];
  }

  private describe(pokemon: PlayerPokemon): MenuEntry {
    const held = getPokelockeHeldItemSlot(this.session, pokemon.id);
    const newMoves = getNewMoves(this.session, pokemon.id).length;
    const isEvolving = this.session.coop!.evolutions?.some(({ pokemonId }) => pokemonId === pokemon.id);
    const types = pokemon.getTypes().map(getTypeName).join("/");
    const moves = pokemon.moveset.map(move => move.getName()).join(", ");
    const item = held ? `, holding the ${getPokelockeItemLabel(held.itemId)}` : "";
    return {
      label: pokemon.getNameToRender(),
      detail: newMoves > 0 ? `${newMoves} new move${newMoves > 1 ? "s" : ""}` : `Lv. ${pokemon.level}`,
      description: `${types}, ${pokemon.hp}/${pokemon.getMaxHp()} HP, ${pokemon.getAbility().name}${item}. ${moves}.${isEvolving ? " Evolves when you leave." : ""}`,
      species: getSpeciesView(pokemon, pokemon.species.speciesId),
    };
  }

  private getHeldItems() {
    return this.partners.bag.filter(({ itemId }) => getPokelockeItemDefinition(itemId)?.category === "heldItem");
  }

  private async manageMember(pokemon: PlayerPokemon): Promise<void> {
    const { session } = this;
    const name = pokemon.getNameToRender();
    const held = getPokelockeHeldItemSlot(session, pokemon.id);
    const action = await this.pickFrom<"lead" | "moves" | "remember" | "item" | "take" | "deposit">(
      name,
      [
        ...(this.isOnTheRoad || this.getTeam()[0] === pokemon
          ? []
          : [{ label: "Make lead", description: `${name} comes out first in battle.`, value: "lead" } as const]),
        ...(this.isOnTheRoad
          ? []
          : [{ label: "Moves", description: "Change what it can do in battle.", value: "moves" } as const]),
        ...(!this.isOnTheRoad && this.getShop().hasReminder
          ? [{ label: "Remember a move", description: "The move reminder is in town.", value: "remember" } as const]
          : []),
        { label: "Give an item", description: "Pick from the held items in your bag.", value: "item" },
        ...(held
          ? [
              {
                label: "Take its item",
                description: `The ${getPokelockeItemLabel(held.itemId)} goes back to your bag.`,
                value: "take",
              } as const,
            ]
          : []),
        ...(!this.isOnTheRoad && this.getTeam().length > 1
          ? [{ label: "Send to box", description: "Its item goes back to the bag.", value: "deposit" } as const]
          : []),
      ],
      undefined,
      pokemon,
    );
    if (!action || !this.isHere(pokemon)) {
      return;
    }
    switch (action) {
      case "lead": {
        const party = globalScene.getPlayerParty();
        const first = this.getTeam()[0];
        party.splice(party.indexOf(pokemon), 1);
        party.splice(party.indexOf(first), 0, pokemon);
        break;
      }
      case "moves":
        await this.changeMoves(pokemon);
        break;
      case "remember":
        await this.remember(pokemon);
        break;
      case "item":
        await this.pickItemFor(pokemon);
        break;
      case "take":
        unequipPokelockeHeldItem(session, pokemon.id);
        break;
      case "deposit":
        if (!getCoopProblem(session, pokemon, null)) {
          deposit(session, pokemon);
        }
    }
    redrawTown();
  }

  /** The other player may have changed something while the friend was thinking. */
  private isHere(pokemon: PlayerPokemon): boolean {
    return this.getTeam().includes(pokemon);
  }

  private async takeAlong(id: number): Promise<void> {
    const { session } = this;
    const getPlace = () => session.livingBox.findIndex(boxed => boxed.id === id);
    if (getPlace() < 0) {
      return;
    }
    if (hasCoopRoom(session, true)) {
      await withdrawPokemon(session, getPlace());
    } else {
      const outgoing = await this.pickFrom(
        `You can take ${COOP_PARTY_SIZE} along. Who stays here?`,
        this.getTeam().map(pokemon => ({ ...this.describe(pokemon), value: pokemon })),
      );
      if (!outgoing || !this.isHere(outgoing) || getPlace() < 0 || getCoopProblem(session, outgoing, getPlace())) {
        return;
      }
      await swapWithBox(session, outgoing, getPlace());
    }
    redrawTown();
  }

  private async useItem(itemId: string): Promise<void> {
    const { session } = this;
    // Medicine helps the other player's team as well.
    const isMedicine = getPokelockeItemDefinition(itemId)?.category === "medicine";
    const pokemon = await this.pickFrom(
      `Who gets the ${getPokelockeItemLabel(itemId)}?`,
      (isMedicine ? globalScene.getPlayerParty() : this.getTeam())
        .filter(candidate => this.canUse(itemId, candidate))
        .map(candidate => ({ ...this.describe(candidate), value: candidate })),
      "Nobody can use it right now.",
    );
    if (!pokemon || !(isMedicine ? globalScene.getPlayerParty().includes(pokemon) : this.isHere(pokemon))) {
      return;
    }
    if (isMedicine) {
      applyMedicine(this.partners, itemId, pokemon);
      void pokemon.updateInfo(true);
    } else if (getPokelockeItemDefinition(itemId)?.category === "heldItem") {
      this.equip(pokemon, itemId);
    } else if (getPokelockeItemDefinition(itemId)?.category === "evolution") {
      // Evolving would interrupt the other player.
      const others = (session.coop!.evolutions ?? []).filter(({ pokemonId }) => pokemonId !== pokemon.id);
      session.coop!.evolutions = [...others, { pokemonId: pokemon.id, itemId }];
    } else if (itemId === "ability-capsule") {
      useAbilityCapsule(this.partners, pokemon);
    } else if (itemId === MAX_MUSHROOMS) {
      useMaxMushrooms(this.partners, pokemon);
    } else {
      useTeraShard(this.partners, pokemon, itemId);
    }
    redrawTown();
  }

  private canUse(itemId: string, pokemon: PlayerPokemon): boolean {
    const { session } = this;
    const category = getPokelockeItemDefinition(itemId)?.category;
    if (category === "medicine") {
      return canUseMedicine(itemId, pokemon);
    }
    if (category === "heldItem") {
      return canMakeUseOf(session, itemId, pokemon);
    }
    if (category === "evolution") {
      return !!getItemEvolution(pokemon, itemId);
    }
    if (itemId === "ability-capsule") {
      return canUseAbilityCapsule(pokemon);
    }
    if (itemId === MAX_MUSHROOMS) {
      const forms = getFormsFor(pokemon.species.speciesId, pokemon.getFormKey(), "dynamax");
      return forms.length > 0 && !hasEatenMushrooms(session, pokemon.id);
    }
    return getShardType(itemId) !== undefined && canUseTeraShard(pokemon, itemId);
  }

  // #region Shop

  private getShop(): TownShop {
    const { session } = this;
    const { pokelocke } = globalScene.gameData;
    return getTownShop(session, pokelocke, getUsefulEvolutionItems(session), getUsefulPowerItems(session));
  }

  private createShop(): Entry<Errand>[] {
    const { session } = this;
    const shop = this.getShop();
    const money = getPartnerMoney(session);
    const useful = getUsefulEvolutionItems(session);
    const rare = [
      ...shop.heldItems,
      ...shop.evolutionItems.filter(itemId => useful.includes(itemId)),
      ...shop.powerItems.filter(itemId => isPowerItemMissing(session, itemId)),
    ].filter(itemId => !isSoldOut(session, itemId));
    const createEntry = (itemId: string, isLimited: boolean): Entry<Errand> => {
      const { price } = getPokelockeItemDefinition(itemId)!;
      const entry = describeItem(itemId);
      const stock = isLimited ? "Only one left!" : `You have ${getPokelockeBagQuantity(this.partners, itemId)}.`;
      return {
        ...entry,
        description: `${entry.description} ${stock}`,
        detail: formatPrice(price),
        dimmed: money < price,
        value: () => this.buy(itemId, isLimited),
      };
    };
    return [
      {
        label: "Sell something",
        description: "The shop pays half the price. The money is yours alone.",
        icon: getItemFrame("nugget"),
        value: () => this.sell(),
      },
      ...rare.map(itemId => createEntry(itemId, true)),
      ...shop.tms
        .filter(({ moveId }) => !isSoldOut(session, getTmKey(moveId)))
        .map(({ moveId, price }) => {
          const students = this.getTeam().filter(pokemon => canLearnTm(pokemon, moveId));
          const names = students.map(pokemon => pokemon.getNameToRender()).join(", ");
          const { label, description } = describeMove(moveId);
          return {
            label: `TM ${label}`,
            description: `For: ${names || "nobody in your team"}. ${description}`,
            detail: formatPrice(price),
            icon: `tm_${PokemonType[allMoves[moveId].type].toLowerCase()}`,
            dimmed: money < price || students.length === 0,
            value: () => this.buyTm(moveId, price),
          };
        }),
      ...getMartStock(session.badges)
        .filter(itemId => !rare.includes(itemId))
        .map(itemId => createEntry(itemId, false)),
    ];
  }

  private async buy(itemId: string, isLimited: boolean): Promise<void> {
    const { session } = this;
    const { price, label } = getPokelockeItemDefinition(itemId)!;
    const affordable = Math.floor(getPartnerMoney(session) / price);
    if (affordable === 0) {
      return;
    }
    const quantity = await this.pickFrom(
      `Buy the ${label}?`,
      (isLimited ? [1] : [1, 2, 3, 5, 10])
        .filter(amount => amount <= affordable)
        .map(amount => ({
          label: `Buy ${amount}`,
          detail: formatPrice(amount * price),
          description: "It goes to your bag.",
          icon: getItemFrame(itemId),
          value: amount,
        })),
    );
    if (!quantity || (isLimited && isSoldOut(session, itemId)) || !payAsPartner(session, quantity * price)) {
      return;
    }
    if (isLimited) {
      takeOffShelf(session, itemId);
    }
    addPokelockeBagItem(this.partners, itemId, quantity);
    redrawTown();
  }

  private async sell(): Promise<void> {
    const { partners } = this;
    const itemId = await this.pickFrom(
      "What do you want to sell?",
      partners.bag
        .filter(entry => getSellPrice(entry.itemId) > 0)
        .map(entry => ({
          ...describeItem(entry.itemId),
          detail: `x${entry.quantity}, ${formatPrice(getSellPrice(entry.itemId))}`,
          value: entry.itemId,
        })),
      "There is nothing in your bag that the shop would buy.",
    );
    if (itemId) {
      this.session.coop!.partnerMoney = getPartnerMoney(this.session) + sellPokelockeItem(partners, itemId, 1);
      redrawTown();
    }
  }

  private async buyTm(moveId: MoveId, price: number): Promise<void> {
    const { session } = this;
    if (getPartnerMoney(session) < price) {
      return;
    }
    const pokemon = await this.pickFrom(
      `Teach ${allMoves[moveId].name} to whom?`,
      this.getTeam()
        .filter(candidate => canLearnTm(candidate, moveId))
        .map(candidate => ({ ...this.describe(candidate), value: candidate })),
      "Nobody in your team can learn it.",
    );
    const key = getTmKey(moveId);
    if (!pokemon || !this.isHere(pokemon) || isSoldOut(session, key) || !payAsPartner(session, price)) {
      return;
    }
    takeOffShelf(session, key);
    addTaughtMove(pokemon, moveId);
    redrawTown();
    await this.makeRoom(pokemon, moveId);
  }

  private async remember(pokemon: PlayerPokemon): Promise<void> {
    const { session } = this;
    const move = await this.pickFrom(
      `What should ${pokemon.getNameToRender()} remember?`,
      getForgottenMoves(pokemon)
        .filter(({ level }) => pokemon.level >= level)
        .map(({ moveId, level }) => {
          const price = getReminderPrice(level);
          return {
            ...describeMove(moveId),
            detail: formatPrice(price),
            dimmed: getPartnerMoney(session) < price,
            value: { moveId, price },
          };
        }),
      "There is nothing that it could remember yet.",
      pokemon,
    );
    if (move && this.isHere(pokemon) && payAsPartner(session, move.price)) {
      addTaughtMove(pokemon, move.moveId);
      await this.makeRoom(pokemon, move.moveId);
    }
  }

  // #endregion
  // #region Trading

  private createDeals(): Entry<Errand>[] {
    const { session } = this;
    const coop = session.coop!;
    const { offer } = coop;
    const gifts: Entry<Errand>[] = [
      {
        label: "Give an item",
        description: "Hand something from your bag to your friend.",
        icon: getItemFrame("leftovers"),
        value: () => this.giveItem(),
      },
      {
        label: "Send money",
        description: `Your friend has ${formatPrice(globalScene.money)}.`,
        icon: getItemFrame("nugget"),
        value: () => this.giveMoney(),
      },
    ];
    if (!offer) {
      return [
        {
          label: "Offer a trade",
          description: "Pokemon for Pokemon, or as a present. They keep what they hold.",
          icon: getItemFrame("linking-cord"),
          value: () => this.makeOffer(),
        },
        ...gifts,
      ];
    }
    const description = `${describeOffer(session, offer)}.`;
    if (offer.by === "partner") {
      return [
        {
          label: "Take back your offer",
          description: `You offer ${description}`,
          value: async () => {
            coop.offer = undefined;
            redrawTown();
          },
        },
        ...gifts,
      ];
    }
    const settle = (isAccepted: boolean) => async () => {
      if (coop.offer !== offer) {
        return;
      }
      coop.offer = undefined;
      if (isAccepted) {
        carryOutTrade(session, offer);
      }
      redrawTown();
    };
    return [
      {
        label: "Accept their offer",
        detail: "New",
        description: `Your friend offers ${description}`,
        value: settle(true),
      },
      { label: "Decline their offer", description: `Your friend offers ${description}`, value: settle(false) },
      ...gifts,
    ];
  }

  private async giveItem(): Promise<void> {
    const itemId = await this.pickFrom(
      "What do you want to give away?",
      this.partners.bag.map(entry => ({
        ...describeItem(entry.itemId),
        detail: `x${entry.quantity}`,
        value: entry.itemId,
      })),
      "Your bag is empty.",
    );
    if (itemId && handOver(this.session, "partner", itemId)) {
      redrawTown();
    }
  }

  private async giveMoney(): Promise<void> {
    const amount = await this.pickFrom(
      "How much do you want to send?",
      getAmounts(getPartnerMoney(this.session)).map(value => ({
        label: formatPrice(value),
        description: "It goes to your friend right away.",
        value,
      })),
      "You have no money.",
    );
    if (amount && sendMoney(this.session, "partner", amount)) {
      redrawTown();
    }
  }

  private async makeOffer(): Promise<void> {
    const { session } = this;
    const list = (ofPartner: boolean) =>
      getTradables(session, ofPartner).map(({ id, name, level, isAlong, species }) => ({
        label: name,
        species,
        detail: `Lv. ${level}${isAlong ? "" : " (box)"}`,
        description: "",
        value: id,
      }));
    const gives = await this.pickFrom("Who do you want to give away?", list(true));
    if (gives === null) {
      return;
    }
    const wants = await this.pickFrom<number | "nobody">("Who do you want for it?", [
      ...list(false),
      { label: "Nobody, it's a present", description: "", value: "nobody" },
    ]);
    if (wants === null || session.coop!.offer) {
      return;
    }
    const offer: TradeOffer = { by: "partner", gives, wants: wants === "nobody" ? null : wants };
    const problem = getTradeProblem(session, offer);
    if (problem) {
      await this.pickFrom("That does not work", [{ label: "Back", description: problem, value: null }]);
      return;
    }
    session.coop!.offer = offer;
    redrawTown();
  }

  // #endregion

  private async pickItemFor(pokemon: PlayerPokemon): Promise<void> {
    const itemId = await this.pickFrom(
      `What should ${pokemon.getNameToRender()} hold?`,
      this.getHeldItems()
        .filter(entry => canMakeUseOf(this.session, entry.itemId, pokemon))
        .map(entry => ({ ...describeItem(entry.itemId), detail: `x${entry.quantity}`, value: entry.itemId })),
      "There is nothing for it in your bag.",
      pokemon,
    );
    if (itemId) {
      this.equip(pokemon, itemId);
    }
  }

  private equip(pokemon: PlayerPokemon, itemId: string): void {
    if (this.isHere(pokemon)) {
      // If the last one is gone by now, nothing happens.
      equipPokelockeHeldItem(this.partners, pokemon.id, itemId);
      redrawTown();
    }
  }

  private async changeMoves(pokemon: PlayerPokemon): Promise<void> {
    const { session } = this;
    const name = pokemon.getNameToRender();
    const newMoves = getNewMoves(session, pokemon.id);
    const spare = getSpareMoves(pokemon);
    const moveId = await this.pickFrom<MoveId>(
      `${name}: which move comes in?`,
      [...spare.filter(id => newMoves.includes(id)), ...spare.filter(id => !newMoves.includes(id))].map(id => ({
        ...describeMove(id),
        ...(newMoves.includes(id) ? { detail: "New" } : {}),
        value: id,
      })),
      "It has not learned anything else yet.",
      pokemon,
    );
    if (moveId !== null && this.isHere(pokemon)) {
      await this.makeRoom(pokemon, moveId);
    }
  }

  /** Swap a move in that a Pokemon knows how to use. */
  private async makeRoom(pokemon: PlayerPokemon, moveId: MoveId): Promise<void> {
    const slot = await this.pickFrom(
      `Which one makes room for ${allMoves[moveId].name}?`,
      pokemon.moveset.map((move, value) => ({ ...describeMove(move.moveId), value })),
      undefined,
      pokemon,
    );
    if (slot === null || !this.isHere(pokemon)) {
      return;
    }
    pokemon.setMove(slot, moveId);
    void initMoveAnim(moveId).then(() => loadMoveAnimAssets([moveId], true));
    globalScene.triggerPokemonFormChange(pokemon, SpeciesFormChangeMoveLearnedTrigger);
    clearNewMoves(this.session, pokemon.id);
  }

  // #endregion
}

function describeItem(itemId: string): MenuEntry {
  return {
    label: getPokelockeItemLabel(itemId),
    description: getPokelockeItemDefinition(itemId)?.description ?? "",
    icon: getItemFrame(itemId),
  };
}

function describeMove(moveId: MoveId): MenuEntry {
  const { name, type, power, accuracy, pp, effect } = allMoves[moveId];
  const numbers = power > 0 ? `power ${power}, ` : "";
  return {
    label: name,
    detail: getTypeName(type),
    description: `${getTypeName(type)}, ${numbers}accuracy ${accuracy > 0 ? accuracy : "---"}, ${pp} PP. ${effect}`,
  };
}

/** Let the other player see what the friend changed. */
function redrawTown(): void {
  const { screen } = globalScene.ui.handlers[UiMode.POKELOCKE_SCREEN] as PokelockeScreenUiHandler;
  if (screen?.isWaiting && globalScene.ui.getMode() === UiMode.POKELOCKE_SCREEN) {
    screen.onTeamChange();
  }
}

let town: PartnerTown | null = null;

/** Let the friend look after their team. If they already do, show them what changed. */
export function openPartnerTown(session: PokelockeSessionData): void {
  const host = getCoopHost();
  if (town?.isOpen && town.session === session) {
    town.renew();
    return;
  }
  town?.close();
  town = session.coop && host ? new PartnerTown(session, host) : null;
}

/** Let the friend patch up between battles, if there is anything that they could do. */
export function openPartnerKit(session: PokelockeSessionData): void {
  const host = getCoopHost();
  town?.close();
  town =
    session.coop && host?.isGuestHere && PartnerTown.isKitUseful(session) ? new PartnerTown(session, host, true) : null;
}

/** Wait until the friend is ready to go on. Whoever runs the game can leave without them after a while. */
export async function waitForPartner(): Promise<void> {
  const { ui } = globalScene;
  while (isPartnerBusy()) {
    await ui.setMode(UiMode.MESSAGE);
    ui.showText("Your friend is still getting ready...", 0);
    const end = Date.now() + PATIENCE_MS;
    while (isPartnerBusy() && Date.now() < end) {
      await new Promise(resolve => window.setTimeout(resolve, 100));
    }
    ui.clearText();
    if (
      isPartnerBusy()
      && (await confirmChoice("Your friend is not ready yet. Go on anyway?", "Go on", "Wait for them"))
    ) {
      return;
    }
  }
}

/** Let the friend know about something that the other player did, such as an offer. */
export function showPartnerTown(): void {
  town?.show();
}

/** Let the friend's team evolve, now that both are leaving. */
export function startPartnerEvolutions(session: PokelockeSessionData): void {
  const { coop } = session;
  for (const { pokemonId, itemId } of coop?.evolutions ?? []) {
    const pokemon = globalScene.getPlayerParty().find(({ id }) => id === pokemonId);
    if (pokemon && isPartners(pokemon, session)) {
      useEvolutionItem(asPartner(session), pokemon, itemId);
    }
  }
  if (coop) {
    coop.evolutions = [];
    coop.offer = undefined;
  }
}

export function closePartnerTown(): void {
  town?.close();
  town = null;
}

/** Whether the friend is here, but has not said that they are ready to leave. */
export function isPartnerBusy(): boolean {
  return !!town?.isOpen && !!getCoopHost()?.isGuestHere && !town.session.coop?.isPartnerReady;
}
