/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { addPokelockeBagItem, asPartner } from "#pokelocke/items/bag";
import type { LootView } from "#pokelocke/pvp/protocol";
import { peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeBagEntry, PokelockeSessionData } from "#pokelocke/run/run-state";

type Side = "own" | "partner";

/** How many things fit on the screen at once. Anything else waits for the next time. */
export const MAX_LOOT = 16;

/** Take something along. Two friends put it on a pile, and share that out later. */
export function addFind(session: PokelockeSessionData, itemId: string, quantity: number): void {
  const { coop } = session;
  if (!coop) {
    addPokelockeBagItem(session, itemId, quantity);
    return;
  }
  coop.loot ??= [];
  const entry = coop.loot.find(other => other.itemId === itemId);
  if (entry) {
    entry.quantity += quantity;
  } else {
    coop.loot.push({ itemId, quantity });
  }
}

/** Two friends share out what they found at the end of a stretch of road, so that there is something to choose from. */
export function isLootDue(session: PokelockeSessionData): boolean {
  const next = peekNextPokelockeBattle(session);
  const loot = session.coop?.loot ?? [];
  return loot.length > 0 && !!next && next.step === next.node.steps[0];
}

/** Two friends pick from the same pile. Both see what the other one wants, and both have to confirm. */
export class LootShare {
  private readonly items: PokelockeBagEntry[];
  private readonly wishes: Record<Side, Set<number>> = { own: new Set(), partner: new Set() };
  private readonly isReady: Record<Side, boolean> = { own: false, partner: false };

  constructor(private readonly session: PokelockeSessionData) {
    const loot = session.coop?.loot ?? [];
    // A stack comes in two halves, so that both can have some of it.
    const halves = loot.flatMap(({ itemId, quantity }) =>
      [Math.ceil(quantity / 2), Math.floor(quantity / 2)]
        .filter(half => half > 0)
        .map(half => ({ itemId, quantity: half })),
    );
    this.items = halves.length > MAX_LOOT ? loot.slice(0, MAX_LOOT).map(entry => ({ ...entry })) : halves;
  }

  private get hasConflict(): boolean {
    return [...this.wishes.own].some(index => this.wishes.partner.has(index));
  }

  /**
   * Want something, or not any more. This calls for both to confirm again.
   * @param index - The place on the pile, or `null` to confirm or take that back
   */
  public act(by: Side, index: number | null): void {
    if (index === null) {
      this.isReady[by] = !this.isReady[by] && !this.hasConflict;
      return;
    }
    if (!this.items[index]) {
      return;
    }
    const wishes = this.wishes[by];
    if (!wishes.delete(index)) {
      wishes.add(index);
    }
    this.isReady.own = false;
    this.isReady.partner = false;
  }

  /** @param isAlone - Whether the friend is away, so that nobody waits for them */
  public isSettled(isAlone: boolean): boolean {
    return this.isReady.own && !this.hasConflict && (this.isReady.partner || isAlone);
  }

  public getView(by: Side, isFriendHere = true): LootView {
    const other = by === "own" ? "partner" : "own";
    return {
      items: this.items.map((item, index) => ({
        ...item,
        isMine: this.wishes[by].has(index),
        isTheirs: this.wishes[other].has(index),
      })),
      isReady: this.isReady[by],
      isFriendReady: this.isReady[other],
      isFriendHere,
    };
  }

  /** Put everything into the bags. What nobody asked for goes to whoever has less, one thing at a time. */
  public dealOut(): void {
    const { items, session, wishes } = this;
    const { own, partner } = wishes;
    items.forEach(({ itemId, quantity }, index) => {
      if (!own.has(index) && !partner.has(index)) {
        (own.size <= partner.size ? own : partner).add(index);
      }
      addPokelockeBagItem(own.has(index) ? session : asPartner(session), itemId, quantity);
      const { loot } = session.coop!;
      const entry = loot!.find(other => other.itemId === itemId)!;
      entry.quantity -= quantity;
      if (entry.quantity === 0) {
        loot!.splice(loot!.indexOf(entry), 1);
      }
    });
  }
}
