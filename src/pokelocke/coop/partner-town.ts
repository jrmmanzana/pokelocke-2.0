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
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { type CoopHost, getCoopHost } from "#pokelocke/coop/coop-host";
import { COOP_PARTY_SIZE, hasCoopRoom, isPartners } from "#pokelocke/coop/owners";
import { equipPokelockeHeldItem, getPokelockeHeldItemSlot, unequipPokelockeHeldItem } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import type { MenuEntry, MenuTab, SpeciesView } from "#pokelocke/pvp/protocol";
import { clearNewMoves, getNewMoves, getSpareMoves } from "#pokelocke/rules/move-pool";
import { canMakeUseOf } from "#pokelocke/rules/power-gifts";
import { withdrawPokemon } from "#pokelocke/run/living-box";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { deposit, getCoopProblem, swapWithBox } from "#pokelocke/town/pc-visit";
import { getSavedName } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";
import { getTypeName } from "#pokelocke/ui/menu";
import type { PokelockeScreenUiHandler } from "#ui/pokelocke-screen-ui-handler";

interface Entry<T> extends MenuEntry {
  value: T;
}

interface Tab<T> extends Omit<MenuTab, "entries"> {
  entries: Entry<T>[];
}

/** What the friend can start from the first menu. */
type Errand = (() => Promise<void>) | "ready";

/** The town of the friend, who goes through menus on their own screen while the other player walks around. */
class PartnerTown {
  private cancel: (() => void) | null = null;
  private isOver = false;
  private isStale = false;
  private tab = 0;

  constructor(
    public readonly session: PokelockeSessionData,
    private readonly host: CoopHost,
  ) {
    this.setReady(false);
    void this.run();
  }

  public close(): void {
    this.isOver = true;
    this.cancel?.();
  }

  public get isOpen(): boolean {
    return !this.isOver;
  }

  /** Show the first menu again, because the other player changed something. */
  public renew(): void {
    this.isStale = true;
    this.cancel?.();
  }

  private setReady(isReady: boolean): void {
    this.session.coop!.isPartnerReady = isReady;
    redrawTown();
  }

  private async run(): Promise<void> {
    while (!this.isOver) {
      this.isStale = false;
      const errand = await this.pick<Errand>("Your side of town", this.createTabs(), true);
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
      ...(about ? { portrait: getSpeciesView(about) } : {}),
      tab: isRoot ? this.tab : 0,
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
    while (!this.isOver && globalScene.phaseManager.getCurrentPhase()?.phaseName !== "PokelockeTownPhase") {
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
    return [
      {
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
      },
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
            species: {
              id: boxed.species,
              look: {
                female: boxed.gender === 1,
                formIndex: boxed.formIndex,
                shiny: boxed.shiny,
                variant: boxed.variant,
              },
            },
            value: () => this.takeAlong(boxed.id),
          })),
      },
      {
        name: "Held items",
        icon: getItemFrame("leftovers"),
        empty: "There are no held items in the bag that you two share.",
        entries: this.getHeldItems().map(({ itemId, quantity }) => ({
          ...describeItem(itemId),
          detail: `x${quantity}`,
          value: () => this.giveToSomebody(itemId),
        })),
      },
    ];
  }

  private describe(pokemon: PlayerPokemon): MenuEntry {
    const held = getPokelockeHeldItemSlot(this.session, pokemon.id);
    const newMoves = getNewMoves(this.session, pokemon.id).length;
    const types = pokemon.getTypes().map(getTypeName).join("/");
    const moves = pokemon.moveset.map(move => move.getName()).join(", ");
    const item = held ? `, holding the ${getPokelockeItemLabel(held.itemId)}` : "";
    return {
      label: pokemon.getNameToRender(),
      detail: newMoves > 0 ? `${newMoves} new move${newMoves > 1 ? "s" : ""}` : `Lv. ${pokemon.level}`,
      description: `${types}, ${pokemon.hp}/${pokemon.getMaxHp()} HP, ${pokemon.getAbility().name}${item}. ${moves}.`,
      species: getSpeciesView(pokemon),
    };
  }

  private getHeldItems() {
    return this.session.bag.filter(({ itemId }) => getPokelockeItemDefinition(itemId)?.category === "heldItem");
  }

  private async manageMember(pokemon: PlayerPokemon): Promise<void> {
    const { session } = this;
    const name = pokemon.getNameToRender();
    const held = getPokelockeHeldItemSlot(session, pokemon.id);
    const action = await this.pickFrom<"lead" | "moves" | "item" | "take" | "deposit">(
      name,
      [
        ...(this.getTeam()[0] === pokemon
          ? []
          : [{ label: "Make lead", description: `${name} comes out first in battle.`, value: "lead" } as const]),
        { label: "Moves", description: "Change what it can do in battle.", value: "moves" },
        { label: "Give an item", description: "Pick from the held items that you two share.", value: "item" },
        ...(held
          ? [
              {
                label: "Take its item",
                description: `The ${getPokelockeItemLabel(held.itemId)} goes back to the bag that you two share.`,
                value: "take",
              } as const,
            ]
          : []),
        ...(this.getTeam().length > 1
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

  private async giveToSomebody(itemId: string): Promise<void> {
    const holder = await this.pickFrom(
      `Who holds the ${getPokelockeItemLabel(itemId)}?`,
      this.getTeam()
        .filter(pokemon => canMakeUseOf(this.session, itemId, pokemon))
        .map(pokemon => ({ ...this.describe(pokemon), value: pokemon })),
      "Nobody in your team can use it.",
    );
    if (holder) {
      this.equip(holder, itemId);
    }
  }

  private async pickItemFor(pokemon: PlayerPokemon): Promise<void> {
    const itemId = await this.pickFrom(
      `What should ${pokemon.getNameToRender()} hold?`,
      this.getHeldItems()
        .filter(entry => canMakeUseOf(this.session, entry.itemId, pokemon))
        .map(entry => ({ ...describeItem(entry.itemId), detail: `x${entry.quantity}`, value: entry.itemId })),
      "There is nothing for it in the bag that you two share.",
      pokemon,
    );
    if (itemId) {
      this.equip(pokemon, itemId);
    }
  }

  private equip(pokemon: PlayerPokemon, itemId: string): void {
    if (this.isHere(pokemon)) {
      // If the last one is gone by now, nothing happens.
      equipPokelockeHeldItem(this.session, pokemon.id, itemId);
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
    if (moveId === null || !this.isHere(pokemon)) {
      return;
    }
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
    clearNewMoves(session, pokemon.id);
  }

  // #endregion
}

function getSpeciesView({ species, gender, formIndex, shiny, variant }: PlayerPokemon): SpeciesView {
  return { id: species.speciesId, look: { female: gender === 1, formIndex, shiny, variant } };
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

export function closePartnerTown(): void {
  town?.close();
  town = null;
}

/** Whether the friend is here, but has not said that they are ready to leave. */
export function isPartnerBusy(): boolean {
  return !!town?.isOpen && !!getCoopHost()?.isGuestHere && !town.session.coop?.isPartnerReady;
}
