/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Gender } from "#data/gender";
import { Button } from "#enums/buttons";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { equipPokelockeHeldItem, getPokelockeBagQuantity, getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine } from "#pokelocke/items/medicine";
import type { PokelockeBagEntry, PokelockeSessionData } from "#pokelocke/run/run-state";
import { addSpeciesIcon, getItemFrame } from "#pokelocke/ui/icons";
import { JourneyStrip } from "#pokelocke/ui/journey-strip";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";

const ROWS = 6;
const ROW_HEIGHT = 18;
const PARTY = { x: 4, y: 24, width: 156 };
const BAG = { x: 166, y: 24, width: 146 };
const CONTINUE = { x: 228, y: 151, width: 86, height: 15 };
const HP_BAR_WIDTH = 48;

type Side = "party" | "bag" | "continue";
interface Position {
  side: Side;
  index: number;
}

/**
 * The party next to the bag, for patching up between two battles.
 * Pick an item and then a Pokemon, or the other way around. Resolves once the player moves on.
 */
export class FieldKitScreen extends PokelockeScreen<void> {
  private cursor: Position = { side: "continue", index: 0 };
  /** What was picked first and is waiting for its counterpart. */
  private pickedItem: string | null = null;
  private pickedPokemon: PlayerPokemon | null = null;
  private scroll = 0;
  private notice: string | null = null;

  constructor(
    private readonly session: PokelockeSessionData,
    private readonly nextUp: string,
  ) {
    super("field-kit");
    this.root.add(globalScene.add.rectangle(0, 0, 320, 180, 0x2c6858).setOrigin(0));
    for (let y = 0; y < 180; y += 12) {
      this.root.add(globalScene.add.rectangle(0, y, 320, 6, 0x307060).setOrigin(0));
    }
  }

  /** Everything that can be used on a Pokemon. */
  private get items(): PokelockeBagEntry[] {
    return this.session.bag.filter(({ itemId }) => getPokelockeItemDefinition(itemId)?.category !== "pokeball");
  }

  private canUse(itemId: string, pokemon: PlayerPokemon): boolean {
    return getPokelockeItemDefinition(itemId)?.category === "heldItem"
      ? getPokelockeHeldItemSlot(this.session, pokemon.id)?.itemId !== itemId
      : canUseMedicine(itemId, pokemon);
  }

  // #region Drawing

  protected draw(): void {
    const { items, cursor } = this;
    cursor.index = Phaser.Math.Clamp(cursor.index, 0, Math.max(this.getCount(cursor.side) - 1, 0));
    const focus = cursor.side === "bag" ? cursor.index : this.scroll;
    this.scroll = Phaser.Math.Clamp(this.scroll, Math.max(focus - ROWS + 1, 0), focus);
    this.scroll = Math.min(this.scroll, Math.max(items.length - ROWS, 0));

    this.panel(0, 0, 320, 19, 0x184038, 0x181828);
    this.text(8, 4, "Catch your breath", 72, TextStyle.SUMMARY_GOLD);
    this.add(new JourneyStrip(88, 2, 150).show(this.session));
    this.text(312, 5, this.nextUp, 60, TextStyle.MESSAGE).setOrigin(1, 0);

    for (const { x, y, width } of [PARTY, BAG]) {
      this.panel(x - 2, y - 2, width + 4, ROWS * ROW_HEIGHT + 3, 0x184038, 0x181828);
    }
    globalScene.getPlayerParty().forEach((pokemon, index) => this.drawPokemon(pokemon, index));
    items.slice(this.scroll, this.scroll + ROWS).forEach((entry, row) => this.drawItem(entry, row));
    if (items.length === 0) {
      this.text(BAG.x + BAG.width / 2, 76, "Your bag is empty", 60, TextStyle.MESSAGE).setOrigin(0.5);
    } else if (items.length > ROWS) {
      const track = ROWS * ROW_HEIGHT;
      const thumb = (track * ROWS) / items.length;
      const top = ((track - thumb) * this.scroll) / (items.length - ROWS);
      this.add(globalScene.add.rectangle(315, BAG.y + top, 2, thumb, 0xf8d858).setOrigin(0));
    }

    this.add(addWindow(2, 137, 222, 41));
    this.text(10, 144, this.describe(), 60).setWordWrapWidth(1240);
    this.button(CONTINUE.x, CONTINUE.y, CONTINUE.width, "Continue", cursor.side === "continue");
  }

  private drawRow(area: typeof PARTY, row: number, isSelected: boolean, isPicked: boolean): number {
    const y = area.y + row * ROW_HEIGHT;
    const fill = isPicked ? 0xd87830 : isSelected ? 0x489880 : 0x286050;
    this.panel(area.x, y, area.width, ROW_HEIGHT - 2, fill, isSelected ? 0xf8d858 : 0x184038);
    return y;
  }

  private drawPokemon(pokemon: PlayerPokemon, index: number): void {
    const { x } = PARTY;
    const isPicked = this.pickedPokemon === pokemon;
    const y = this.drawRow(PARTY, index, this.isAt("party", index), isPicked);
    const alpha = this.pickedItem && !this.canUse(this.pickedItem, pokemon) ? 0.45 : 1;
    const icon = addSpeciesIcon(x + 13, y + 6, pokemon.species.speciesId, {
      female: pokemon.gender === Gender.FEMALE,
      formIndex: pokemon.formIndex,
      shiny: pokemon.shiny,
      variant: pokemon.variant,
    });
    this.add(icon.setScale(0.6)).setAlpha(alpha);
    this.text(x + 27, y + 1, pokemon.getNameToRender(), 54, TextStyle.MESSAGE).setAlpha(alpha);
    this.text(x + 27, y + 8, `Lv. ${pokemon.level}`, 42, TextStyle.MESSAGE).setAlpha(alpha);

    const ratio = pokemon.hp / pokemon.getMaxHp();
    const color = ratio > 0.5 ? 0x58d060 : ratio > 0.25 ? 0xf8c838 : 0xf05040;
    const barX = x + 84;
    this.add(globalScene.add.rectangle(barX, y + 3, HP_BAR_WIDTH, 4, 0x101820).setOrigin(0)).setAlpha(alpha);
    this.add(globalScene.add.rectangle(barX, y + 3, HP_BAR_WIDTH * ratio, 4, color).setOrigin(0)).setAlpha(alpha);
    this.text(barX, y + 8, `${pokemon.hp}/${pokemon.getMaxHp()}`, 42, TextStyle.MESSAGE).setAlpha(alpha);
    if (pokemon.status) {
      const frame = StatusEffect[pokemon.status.effect].toLowerCase();
      this.image(barX + 40, y + 12, getLocalizedSpriteKey("statuses"), frame).setScale(0.8);
    }
    const held = getPokelockeHeldItemSlot(this.session, pokemon.id);
    if (held) {
      this.image(x + PARTY.width - 10, y + 8, "items", getItemFrame(held.itemId)).setScale(0.45);
    }
  }

  private drawItem({ itemId, quantity }: PokelockeBagEntry, row: number): void {
    const { x, width } = BAG;
    const y = this.drawRow(BAG, row, this.isAt("bag", this.scroll + row), this.pickedItem === itemId);
    const candidates = this.pickedPokemon ? [this.pickedPokemon] : globalScene.getPlayerParty();
    const alpha = candidates.some(pokemon => this.canUse(itemId, pokemon)) ? 1 : 0.45;
    this.image(x + 11, y + 8, "items", getItemFrame(itemId))
      .setScale(0.45)
      .setAlpha(alpha);
    this.text(x + 23, y + 3, getPokelockeItemLabel(itemId), 60, TextStyle.MESSAGE).setAlpha(alpha);
    this.text(x + width - 5, y + 3, `x${quantity}`, 60, TextStyle.MESSAGE)
      .setOrigin(1, 0)
      .setAlpha(alpha);
  }

  private describe(): string {
    if (this.notice) {
      return this.notice;
    }
    if (this.pickedItem) {
      return `Use the ${getPokelockeItemLabel(this.pickedItem)} on whom?`;
    }
    if (this.pickedPokemon) {
      return `Use what on ${this.pickedPokemon.getNameToRender()}?`;
    }
    const { side, index } = this.cursor;
    if (side === "bag" && this.items[index]) {
      return getPokelockeItemDefinition(this.items[index].itemId)!.description;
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
    return side === "bag" ? this.items.length : side === "party" ? globalScene.getPlayerParty().length : 1;
  }

  protected press(button: Button): boolean {
    const { side, index } = this.cursor;
    const count = this.getCount(side);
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
        return index > 0 && this.moveTo(side, index - 1);
      case Button.DOWN:
        return side !== "continue" && (index + 1 < count ? this.moveTo(side, index + 1) : this.moveTo("continue", 0));
      case Button.LEFT:
        return side !== "party" && this.moveTo("party", index - this.scroll);
      case Button.RIGHT:
        return side === "party" && this.items.length > 0 && this.moveTo("bag", this.scroll + index);
      default:
        return false;
    }
  }

  public override get isScrollable(): boolean {
    return true;
  }

  public override scrollBy(rows: number): void {
    const scroll = Phaser.Math.Clamp(this.scroll + rows, 0, Math.max(this.items.length - ROWS, 0));
    if (scroll === this.scroll) {
      return;
    }
    this.scroll = scroll;
    if (this.cursor.side === "bag") {
      this.cursor.index = Phaser.Math.Clamp(this.cursor.index, scroll, scroll + ROWS - 1);
    }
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

    if (side === "bag") {
      const itemId = this.items[index].itemId;
      if (this.pickedPokemon) {
        this.use(itemId, this.pickedPokemon);
      } else {
        this.pickedItem = this.pickedItem === itemId ? null : itemId;
      }
    } else {
      const pokemon = globalScene.getPlayerParty()[index];
      if (this.pickedItem) {
        this.use(this.pickedItem, pokemon);
      } else {
        this.pickedPokemon = this.pickedPokemon === pokemon ? null : pokemon;
      }
    }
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
    const toHotspot = (area: typeof PARTY, side: Side, index: number, row: number): Hotspot => ({
      ...area,
      y: area.y + row * ROW_HEIGHT,
      height: ROW_HEIGHT,
      selected: this.isAt(side, index),
      select: () => this.moveTo(side, index),
    });
    return [
      ...globalScene.getPlayerParty().map((_, index) => toHotspot(PARTY, "party", index, index)),
      ...this.items
        .slice(this.scroll, this.scroll + ROWS)
        .map((_, row) => toHotspot(BAG, "bag", this.scroll + row, row)),
      { ...CONTINUE, selected: this.cursor.side === "continue", select: () => this.moveTo("continue", 0) },
    ];
  }

  // #endregion
}
