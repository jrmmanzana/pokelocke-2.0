/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { TextStyle } from "#enums/text-style";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import type { LootView } from "#pokelocke/pvp/protocol";
import { getItemFrame } from "#pokelocke/ui/icons";
import { createDarkButton } from "#pokelocke/ui/party-card";
import { DARK, PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";

const COLUMNS = 4;
const CELL = { x: 4, y: 35, width: 78, height: 26 };
const CONFIRM = { x: 228, y: 151, width: 86, height: 15 };

const MINE = { fill: 0x24508c, line: 0x68b0f8, label: "You" };
const THEIRS = { fill: 0x7c4c1c, line: 0xf8b048, label: "Friend" };
const BOTH = { fill: 0x7c2430, line: 0xf86868, label: "Both!" };

/** What two friends have found. Each clicks what they want, sees what the other one wants, and confirms. */
export class LootScreen extends PokelockeScreen<void> {
  /** The place on the pile, or the number of things on it for the button below. */
  private cursor = 0;

  /** @param onPick - Called with a place on the pile, or `null` to confirm or take that back */
  constructor(
    private view: LootView,
    private readonly onPick: (index: number | null) => void,
  ) {
    super("loot");
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
  }

  public update(view: LootView): void {
    this.view = view;
    this.cursor = Math.min(this.cursor, view.items.length);
    if (this.isWaiting) {
      this.refresh();
    }
  }

  /** Everything is settled. */
  public dismiss(): void {
    if (this.isWaiting) {
      this.finish();
    }
  }

  private get hasConflict(): boolean {
    return this.view.items.some(({ isMine, isTheirs }) => isMine && isTheirs);
  }

  protected draw(): void {
    const { items, isReady, isFriendReady, isFriendHere } = this.view;
    this.panel(0, 0, 320, 18, 0x32375a, 0x101018);
    this.text(8, 3, "Share what you found", 72, TextStyle.SUMMARY_GOLD);
    const friend = isFriendHere
      ? isFriendReady
        ? "Your friend: confirmed"
        : "Your friend: choosing"
      : "Your friend: away";
    this.text(312, 4, friend, 60, TextStyle.MESSAGE).setOrigin(1, 0);
    this.text(8, 21, "Click what you want. Click again to leave it.", 54, TextStyle.MESSAGE);
    items.forEach((_, index) => this.drawItem(index));

    this.add(addWindow(2, 140, 222, 39));
    const item = items.at(this.cursor);
    if (item && !this.hasConflict) {
      this.image(20, 159.5, "items", getItemFrame(item.itemId)).setScale(0.8);
    }
    const textX = item && !this.hasConflict ? 34 : 11;
    this.text(textX, 147, this.describe(), 60).setWordWrapWidth((216 - textX) * 6);
    this.add(createDarkButton(CONFIRM, isReady ? "Take it back" : "Confirm", this.cursor === items.length)).setAlpha(
      this.hasConflict ? 0.5 : 1,
    );
  }

  private describe(): string {
    const { items, isReady } = this.view;
    const wanted = items.find(({ isMine, isTheirs }) => isMine && isTheirs);
    if (wanted) {
      return `You both want the ${getPokelockeItemLabel(wanted.itemId)}! Talk it over.`;
    }
    const item = items.at(this.cursor);
    if (item) {
      return getPokelockeItemDefinition(item.itemId)?.description ?? "";
    }
    if (isReady) {
      return "Waiting for your friend to confirm.";
    }
    return items.some(({ isMine, isTheirs }) => !isMine && !isTheirs)
      ? "What nobody wants goes to whoever gets less."
      : "Everything has found an owner.";
  }

  private getArea(index: number) {
    return {
      x: CELL.x + (index % COLUMNS) * CELL.width,
      y: CELL.y + Math.floor(index / COLUMNS) * CELL.height,
      width: CELL.width - 2,
      height: CELL.height - 2,
    };
  }

  private drawItem(index: number): void {
    const { itemId, quantity, isMine, isTheirs } = this.view.items[index];
    const { x, y, width, height } = this.getArea(index);
    const owner = isMine && isTheirs ? BOTH : isMine ? MINE : isTheirs ? THEIRS : null;
    const isSelected = this.cursor === index;
    this.panel(x, y, width, height, owner?.fill ?? DARK.row, isSelected ? 0xffffff : (owner?.line ?? DARK.wellLine));
    this.image(x + 12, y + height / 2, "items", getItemFrame(itemId)).setScale(0.6);
    const label = this.text(x + 23, y + 3, getPokelockeItemLabel(itemId), 50, TextStyle.MESSAGE);
    label.setScale(label.scaleX * Math.min(1, (width - 26) / label.displayWidth), label.scaleY);
    if (quantity > 1) {
      this.text(x + 23, y + 13, `x${quantity}`, 50, TextStyle.MESSAGE);
    }
    if (owner) {
      this.text(x + width - 4, y + 13, owner.label, 50, TextStyle.MESSAGE).setOrigin(1, 0);
    }
  }

  private moveTo(index: number): boolean {
    this.cursor = index;
    this.refresh();
    return true;
  }

  protected press(button: Button): boolean {
    const { length } = this.view.items;
    const { cursor } = this;
    switch (button) {
      case Button.ACTION:
        if (cursor === length && this.hasConflict) {
          return false;
        }
        this.onPick(cursor === length ? null : cursor);
        return true;
      case Button.UP:
        if (cursor === length) {
          return this.moveTo(length - 1);
        }
        return cursor >= COLUMNS && this.moveTo(cursor - COLUMNS);
      case Button.DOWN:
        return cursor < length && this.moveTo(Math.min(cursor + COLUMNS, length));
      case Button.LEFT:
        return cursor > 0 && this.moveTo(cursor - 1);
      case Button.RIGHT:
        return cursor < length && this.moveTo(cursor + 1);
      default:
        return false;
    }
  }

  public getHotspots(): Hotspot[] {
    const { length } = this.view.items;
    const toHotspot = (area: Omit<Hotspot, "selected" | "select">, index: number): Hotspot => ({
      ...area,
      selected: this.cursor === index,
      select: () => this.moveTo(index),
    });
    return [...this.view.items.map((_, index) => toHotspot(this.getArea(index), index)), toHotspot(CONFIRM, length)];
  }
}
