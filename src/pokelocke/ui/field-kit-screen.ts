/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { equipPokelockeHeldItem, getPokelockeBagQuantity, getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import { canMakeUseOf } from "#pokelocke/rules/power-gifts";
import type { PokelockeBagEntry, PokelockeSessionData } from "#pokelocke/run/run-state";
import { getItemFrame } from "#pokelocke/ui/icons";
import { JourneyStrip } from "#pokelocke/ui/journey-strip";
import { OptionMenu } from "#pokelocke/ui/option-menu";
import { createDarkButton, createPartyCard, getSmallCardArea } from "#pokelocke/ui/party-card";
import { renamePokemon } from "#pokelocke/ui/rename";
import { DARK, PokelockeScreen } from "#pokelocke/ui/screen";
import { showSummary } from "#pokelocke/ui/summary-screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";

const ROWS = 6;
const ROW_HEIGHT = 16;
/** The bag, seen from above. Keep in step with `open_bag` in `generate_art.py`. */
const BAG = { x: 121, y: 20 };
const TOP = BAG.y + 16;
const CARD_COLUMNS = 2;
const CONTINUE = { x: 228, y: 151, width: 86, height: 15 };

type ItemSide = "medicine" | "heldItem";
type Side = "party" | ItemSide | "continue";
const ITEM_SIDES: readonly ItemSide[] = ["medicine", "heldItem"];
const COLUMNS: Record<ItemSide, { x: number; width: number; title: string; icon: string }> = {
  medicine: { x: BAG.x + 5, width: 91, title: "Healing", icon: "potion" },
  heldItem: { x: BAG.x + 102, width: 91, title: "Held items", icon: "leftovers" },
};

interface Position {
  side: Side;
  index: number;
}

/**
 * The party next to the open bag, with healing in one pocket and held items in the other, for patching up between battles.
 * Pick an item and then a Pokemon, or the other way around. Resolves once the player moves on.
 */
export class FieldKitScreen extends PokelockeScreen<void> {
  private cursor: Position = { side: "continue", index: 0 };
  /** What was picked first and is waiting for its counterpart. */
  private pickedItem: string | null = null;
  private pickedPokemon: PlayerPokemon | null = null;
  private readonly scroll: Record<ItemSide, number> = { medicine: 0, heldItem: 0 };
  private notice: string | null = null;
  /** What can be done with the Pokemon under the cursor, while that is being asked. */
  private menu: OptionMenu | null = null;

  constructor(
    private readonly session: PokelockeSessionData,
    private readonly nextUp: string,
  ) {
    super("field-kit");
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
    this.root.add(globalScene.add.image(BAG.x, BAG.y, "pokelocke_open_bag").setOrigin(0));
  }

  private getItems(side: ItemSide): PokelockeBagEntry[] {
    return this.session.bag.filter(({ itemId }) => getPokelockeItemDefinition(itemId)?.category === side);
  }

  /** The item column that the cursor is in, if it is in one. */
  private get itemSide(): ItemSide | undefined {
    return ITEM_SIDES.find(side => side === this.cursor.side);
  }

  private canUse(itemId: string, pokemon: PlayerPokemon): boolean {
    return getPokelockeItemDefinition(itemId)?.category === "heldItem"
      ? getPokelockeHeldItemSlot(this.session, pokemon.id)?.itemId !== itemId
          && canMakeUseOf(this.session, itemId, pokemon)
      : canUseMedicine(itemId, pokemon);
  }

  // #region Drawing

  protected draw(): void {
    const { cursor } = this;
    // The last item of a column may just have been used up.
    if (this.getCount(cursor.side) === 0) {
      cursor.side = "party";
    }
    cursor.index = Phaser.Math.Clamp(cursor.index, 0, Math.max(this.getCount(cursor.side) - 1, 0));

    this.panel(0, 0, 320, 18, 0x32375a, 0x101018);
    this.text(8, 3, "Catch your breath", 72, TextStyle.SUMMARY_GOLD);
    this.add(new JourneyStrip(94, 3, { maxWidth: 126 }).show(this.session));
    this.text(312, 4, this.nextUp, 60, TextStyle.MESSAGE).setOrigin(1, 0);

    globalScene.getPlayerParty().forEach((pokemon, index) => this.drawPokemon(pokemon, index));
    for (const side of ITEM_SIDES) {
      const { x, title, icon } = COLUMNS[side];
      this.image(x + 7, BAG.y + 9, "items", icon).setScale(0.4);
      this.text(x + 15, BAG.y + 5, title, 54, TextStyle.MESSAGE);
      this.drawItems(side);
    }

    this.add(addWindow(2, 140, 222, 39));
    const itemId = this.pickedItem ?? (this.itemSide && this.getItems(this.itemSide)[cursor.index].itemId);
    if (itemId) {
      this.image(20, 159.5, "items", getItemFrame(itemId)).setScale(0.8);
    }
    const textX = itemId ? 34 : 11;
    this.text(textX, 147, this.describe(), 60).setWordWrapWidth((216 - textX) * 6);
    if (this.menu) {
      this.add(this.menu.create());
    } else {
      this.add(createDarkButton(CONTINUE, "Continue", cursor.side === "continue"));
    }
  }

  private drawItems(side: ItemSide): void {
    const { x, width } = COLUMNS[side];
    const items = this.getItems(side);
    const hidden = Math.max(items.length - ROWS, 0);
    let scroll = Math.min(this.scroll[side], hidden);
    if (this.cursor.side === side) {
      const { index } = this.cursor;
      scroll = Phaser.Math.Clamp(scroll, Math.max(index - ROWS + 1, 0), index);
    }
    this.scroll[side] = scroll;

    items.slice(scroll, scroll + ROWS).forEach((entry, row) => this.drawItem(side, entry, row));
    if (items.length === 0) {
      this.text(x + width / 2, 80, "Empty", 54)
        .setOrigin(0.5)
        .setAlpha(0.6);
    } else if (hidden > 0) {
      const track = ROWS * ROW_HEIGHT;
      const thumb = (track * ROWS) / items.length;
      const top = ((track - thumb) * scroll) / hidden;
      this.add(globalScene.add.rectangle(x + width - 1, TOP + top, 1.5, thumb, 0x505868).setOrigin(0));
    }
  }

  private drawPokemon(pokemon: PlayerPokemon, index: number): void {
    const isSelected = this.isAt("party", index);
    const card = createPartyCard(getSmallCardArea(index), pokemon, {
      isSelected,
      isPicked: this.pickedPokemon === pokemon,
    });
    this.add(card).setAlpha(this.pickedItem && !this.canUse(this.pickedItem, pokemon) ? 0.45 : 1);
  }

  private drawItem(side: ItemSide, { itemId, quantity }: PokelockeBagEntry, row: number): void {
    const { x, width } = COLUMNS[side];
    const y = TOP + row * ROW_HEIGHT;
    const isPicked = this.pickedItem === itemId;
    if (isPicked || this.isAt(side, this.scroll[side] + row)) {
      this.panel(x + 1, y + 0.5, width - 3, ROW_HEIGHT - 2, isPicked ? 0x806428 : DARK.rowSelected, 0xf8d858);
    }
    const candidates = this.pickedPokemon ? [this.pickedPokemon] : globalScene.getPlayerParty();
    const alpha = candidates.some(pokemon => this.canUse(itemId, pokemon)) ? 1 : 0.45;
    this.image(x + 10, y + 7.5, "items", getItemFrame(itemId))
      .setScale(0.5)
      .setAlpha(alpha);
    this.text(x + 19, y + 3, getPokelockeItemLabel(itemId), 52).setAlpha(alpha);
    this.text(x + width - 5, y + 3, `x${quantity}`, 52)
      .setOrigin(1, 0)
      .setAlpha(alpha);
  }

  private describe(): string {
    if (this.notice) {
      return this.notice;
    }
    if (this.menu) {
      return `Do what with ${globalScene.getPlayerParty()[this.cursor.index].getNameToRender()}?`;
    }
    if (this.pickedItem) {
      return `Use the ${getPokelockeItemLabel(this.pickedItem)} on whom?`;
    }
    if (this.pickedPokemon) {
      return `Use what on ${this.pickedPokemon.getNameToRender()}?`;
    }
    const { side, index } = this.cursor;
    if (this.itemSide) {
      return getPokelockeItemDefinition(this.getItems(this.itemSide)[index].itemId)!.description;
    }
    if (side === "party") {
      const pokemon = globalScene.getPlayerParty()[index];
      const held = getPokelockeHeldItemSlot(this.session, pokemon.id);
      return `${pokemon.getNameToRender()} is holding ${held ? `the ${getPokelockeItemLabel(held.itemId)}` : "nothing"}.`;
    }
    return "Click an item, then the Pokemon to use it on.";
  }

  // #endregion
  // #region Input

  private isAt(side: Side, index: number): boolean {
    return this.cursor.side === side && this.cursor.index === index;
  }

  private getCount(side: Side): number {
    if (side === "continue") {
      return 1;
    }
    return side === "party" ? globalScene.getPlayerParty().length : this.getItems(side).length;
  }

  protected press(button: Button): boolean {
    if (this.menu) {
      return this.menu.press(button);
    }
    const { side, index } = this.cursor;
    const count = this.getCount(side);
    const rowLength = side === "party" ? CARD_COLUMNS : 1;
    switch (button) {
      case Button.ACTION:
        return this.confirm();
      case Button.CANCEL:
        if (this.pickedItem || this.pickedPokemon) {
          this.release();
          this.refresh();
        } else {
          this.finish();
        }
        return true;
      case Button.UP:
        if (side === "continue") {
          return this.moveTo("party", this.getCount("party") - 1);
        }
        return index >= rowLength && this.moveTo(side, index - rowLength);
      case Button.DOWN:
        if (side === "continue") {
          return false;
        }
        return index + rowLength < count ? this.moveTo(side, index + rowLength) : this.moveTo("continue", 0);
      case Button.LEFT:
        return side === "continue" ? this.moveTo("party", 0) : this.moveSideways(-1);
      case Button.RIGHT:
        return side !== "continue" && this.moveSideways(1);
      default:
        return false;
    }
  }

  /** Go to the same height in the next column that has anything in it. */
  private moveSideways(step: 1 | -1): boolean {
    const { index } = this.cursor;
    const party = globalScene.getPlayerParty();
    if (!this.itemSide) {
      const target = index + step;
      if (Math.floor(target / CARD_COLUMNS) === Math.floor(index / CARD_COLUMNS) && target < party.length) {
        return this.moveTo("party", target);
      }
      const side = step > 0 && ITEM_SIDES.find(candidate => this.getCount(candidate) > 0);
      return !!side && this.moveTo(side, this.scroll[side] + Math.floor(index / CARD_COLUMNS) * CARD_COLUMNS);
    }

    const row = index - this.scroll[this.itemSide];
    const next = ITEM_SIDES[ITEM_SIDES.indexOf(this.itemSide) + step];
    if (next && this.getCount(next) > 0) {
      return this.moveTo(next, this.scroll[next] + row);
    }
    return step < 0 && this.moveTo("party", Math.floor(row / CARD_COLUMNS) * CARD_COLUMNS + 1);
  }

  public override get isScrollable(): boolean {
    return true;
  }

  public override scrollBy(rows: number): void {
    if (this.menu) {
      return;
    }
    // The cursor follows the pointer, so this is the column that the wheel was turned over.
    const side = this.itemSide;
    if (!side) {
      return;
    }
    const scroll = Phaser.Math.Clamp(this.scroll[side] + rows, 0, Math.max(this.getCount(side) - ROWS, 0));
    if (scroll === this.scroll[side]) {
      return;
    }
    this.scroll[side] = scroll;
    this.cursor.index = Phaser.Math.Clamp(this.cursor.index, scroll, scroll + ROWS - 1);
    this.refresh();
  }

  private moveTo(side: Side, index: number): boolean {
    this.cursor = { side, index: Phaser.Math.Clamp(index, 0, Math.max(this.getCount(side) - 1, 0)) };
    this.notice = null;
    this.refresh();
    return true;
  }

  private release(): void {
    this.pickedItem = null;
    this.pickedPokemon = null;
  }

  private confirm(): boolean {
    const { side, index } = this.cursor;
    this.notice = null;
    if (side === "continue") {
      this.finish();
      return true;
    }

    if (this.itemSide) {
      const { itemId } = this.getItems(this.itemSide)[index];
      if (this.pickedPokemon) {
        this.use(itemId, this.pickedPokemon);
      } else {
        this.pickedItem = this.pickedItem === itemId ? null : itemId;
      }
    } else {
      const pokemon = globalScene.getPlayerParty()[index];
      if (this.pickedItem) {
        this.use(this.pickedItem, pokemon);
      } else if (this.pickedPokemon === pokemon) {
        this.pickedPokemon = null;
      } else {
        this.openMenu(pokemon);
      }
    }
    this.refresh();
    return true;
  }

  private openMenu(pokemon: PlayerPokemon): void {
    const party = globalScene.getPlayerParty();
    // The rename form and the summary open on top, and the menu closes once they are done.
    const open = (task: Promise<void>) => {
      void task.then(() => this.isWaiting && this.closeMenu());
      return true;
    };
    const itemSide = ITEM_SIDES.find(side => this.getItems(side).some(({ itemId }) => this.canUse(itemId, pokemon)));
    this.pickedPokemon = null;
    this.menu = new OptionMenu(
      [
        {
          label: "Use item",
          isDimmed: !itemSide,
          run: () => {
            if (!itemSide) {
              return false;
            }
            this.menu = null;
            this.pickedPokemon = pokemon;
            const index = this.getItems(itemSide).findIndex(({ itemId }) => this.canUse(itemId, pokemon));
            return this.moveTo(itemSide, index);
          },
        },
        { label: "Summary", run: () => open(showSummary(pokemon, party)) },
        { label: "Rename", run: () => open(renamePokemon(pokemon)) },
        { label: "Cancel", run: () => this.closeMenu() },
      ],
      () => this.refresh(),
    );
  }

  private closeMenu(): boolean {
    this.menu = null;
    this.refresh();
    return true;
  }

  private use(itemId: string, pokemon: PlayerPokemon): void {
    const { session } = this;
    const name = pokemon.getNameToRender();
    const label = getPokelockeItemLabel(itemId);
    if (!this.canUse(itemId, pokemon)) {
      this.notice = `The ${label} would not do anything for ${name}.`;
      return;
    }

    if (getPokelockeItemDefinition(itemId)?.category === "heldItem") {
      const result = equipPokelockeHeldItem(session, pokemon.id, itemId);
      const returned = result.success && result.returnedItemId;
      this.notice = `${name} is now holding the ${label}.${returned ? ` ${getPokelockeItemLabel(returned)} went back to the bag.` : ""}`;
      this.release();
      return;
    }

    applyMedicine(session, itemId, pokemon);
    globalScene.playSound("se/restore");
    void pokemon.updateInfo(true);
    this.notice = `${name} feels better.`;
    // Keep the bottle in hand while it is still of use, so that several can be used in a row.
    const isStillUseful =
      getPokelockeBagQuantity(session, itemId) > 0
      && globalScene.getPlayerParty().some(candidate => canUseMedicine(itemId, candidate));
    if (this.pickedPokemon || !isStillUseful) {
      this.release();
    }
  }

  public getHotspots(): Hotspot[] {
    const toHotspot = (side: ItemSide, index: number, row: number): Hotspot => ({
      x: COLUMNS[side].x,
      y: TOP + row * ROW_HEIGHT,
      width: COLUMNS[side].width,
      height: ROW_HEIGHT,
      selected: this.isAt(side, index),
      select: () => this.moveTo(side, index),
    });
    const { menu } = this;
    const cards = globalScene.getPlayerParty().map((pokemon, index): Hotspot => {
      const isCurrent = this.isAt("party", index);
      const card = { ...getSmallCardArea(index), select: () => this.moveTo("party", index) };
      if (!menu) {
        return { ...card, selected: isCurrent };
      }
      // With the menu open, pointing at another card does nothing, but a click asks about that one instead.
      const confirm = () => {
        if (isCurrent) {
          this.closeMenu();
        } else {
          this.openMenu(pokemon);
          this.moveTo("party", index);
        }
      };
      return { ...card, selected: true, confirm };
    });
    if (menu) {
      return [...cards, ...menu.getHotspots()];
    }
    return [
      ...cards,
      ...ITEM_SIDES.flatMap(side =>
        this.getItems(side)
          .slice(this.scroll[side], this.scroll[side] + ROWS)
          .map((_, row) => toHotspot(side, this.scroll[side] + row, row)),
      ),
      { ...CONTINUE, selected: this.cursor.side === "continue", select: () => this.moveTo("continue", 0) },
    ];
  }

  // #endregion
}
