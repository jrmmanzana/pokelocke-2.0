/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { Gender } from "#data/gender";
import { Button } from "#enums/buttons";
import type { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { getNewMoves } from "#pokelocke/rules/move-pool";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { getSavedName } from "#pokelocke/ui/format";
import { addSpeciesIcon, getItemFrame, type IconLook } from "#pokelocke/ui/icons";
import { getTypeName } from "#pokelocke/ui/menu";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import { findHotspot, type Hotspot } from "#ui/utils/hotspots";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** A space in the party or in the box, which may be empty. */
export interface BoxPlace {
  kind: "party" | "box";
  index: number;
}

export type BoxChoice =
  | BoxPlace
  | { kind: "move"; from: BoxPlace; to: BoxPlace }
  | { kind: "trainAll" }
  | { kind: "back" };

interface Occupant {
  id: number;
  name: string;
  level: number;
  speciesId: SpeciesId;
  look: IconLook;
  health: string;
}

const CELL = { width: 44, height: 37 };
const PARTY_COLUMNS = 2;
const BOX_COLUMNS = 5;
const ROWS = 3;
const PARTY = { x: 3, y: 21 };
const BOX = { x: 97, y: 21 };
const BOX_SIZE = BOX_COLUMNS * ROWS;
const COLUMNS = PARTY_COLUMNS + BOX_COLUMNS;
/** The row below the grid, holding the buttons. */
const BUTTON_ROW = ROWS;
const BUTTONS = [
  { x: 228, y: 143, width: 86, label: "Candy for all" },
  { x: 228, y: 161, width: 86, label: "Back" },
] as const;

/** The storage system: the party on the left and the box on the right, each with its name and level. */
export class BoxScreen extends PokelockeScreen<BoxChoice> {
  /** Column and row across both grids, with the buttons as an extra row. */
  private column = 0;
  private row = 0;
  private page = 0;
  /** The Pokemon being moved, if any. */
  private held: BoxPlace | null = null;
  /** Follows the mouse while a Pokemon is dragged. */
  private ghost: Phaser.GameObjects.Container | null = null;
  /** The page arrow under a dragged Pokemon, which turns the page once. */
  private draggedOver: Hotspot | null = null;

  constructor(private readonly session: PokelockeSessionData) {
    super("box");
    const add = globalScene.add;
    this.root.add(add.rectangle(0, 0, 320, 180, 0x3878a8).setOrigin(0));
    // The box wallpaper
    for (let x = 0; x < 320; x += 16) {
      for (let y = 0; y < 180; y += 16) {
        this.root.add(add.circle(x + ((y / 16) % 2) * 8, y, 2.5, 0x4888b8));
      }
    }
  }

  private get pageCount(): number {
    return Math.max(Math.ceil(this.session.livingBox.length / BOX_SIZE), 1);
  }

  private get boxOffset(): number {
    return this.page * BOX_SIZE;
  }

  /** Pick a Pokemon up, so that the next place chosen is where it goes. */
  public pickUp(place: BoxPlace): void {
    this.held = place;
  }

  public override refresh(): void {
    super.refresh();
    if (this.ghost) {
      this.root.bringToTop(this.ghost);
    }
  }

  protected override finish(value: BoxChoice): void {
    this.release();
    super.finish(value);
  }

  private release(): void {
    this.held = null;
    this.draggedOver = null;
    this.ghost?.destroy(true);
    this.ghost = null;
  }

  public override startDrag(x: number, y: number): boolean {
    // With a Pokemon already picked up, a click says where it goes.
    if (this.held) {
      return false;
    }
    const cell = findHotspot(this.getCells(), x, y);
    if (!cell) {
      return false;
    }
    cell.select();
    const occupant = this.getSelected();
    if (!occupant) {
      return false;
    }
    this.held = this.getPlace();
    // It only shows once the mouse moves, since this may be a plain click.
    this.ghost = globalScene.add.container(x, y).setVisible(false);
    this.ghost.add(addSpeciesIcon(0, 0, occupant.speciesId, occupant.look));
    this.root.add(this.ghost);
    return true;
  }

  public override drag(x: number, y: number): void {
    if (!this.ghost) {
      return;
    }
    this.ghost.setPosition(x, y);
    if (!this.ghost.visible) {
      this.ghost.setVisible(true);
      this.refresh();
    }
    const spot = findHotspot(this.getHotspots(), x, y);
    if (spot?.direct) {
      if (this.draggedOver?.x !== spot.x) {
        this.draggedOver = spot;
        spot.select();
      }
      return;
    }
    this.draggedOver = null;
    const cell = findHotspot(this.getCells(), x, y);
    if (cell && !cell.selected) {
      cell.select();
    }
  }

  public override endDrag(position?: { x: number; y: number }): boolean {
    if (!this.ghost) {
      return false;
    }
    const isOnCell = position && findHotspot(this.getCells(), position.x, position.y)?.selected;
    if (isOnCell && !this.isHeld(this.getPlace())) {
      return this.drop();
    }
    this.release();
    this.refresh();
    return false;
  }

  /** Put the Pokemon that was picked up where the cursor is. */
  private drop(): boolean {
    const { held } = this;
    const to = this.getPlace();
    if (!held || this.isHeld(to)) {
      this.release();
      this.refresh();
      return true;
    }
    this.finish({ kind: "move", from: held, to });
    return true;
  }

  private isHeld({ kind, index }: BoxPlace): boolean {
    return this.held?.kind === kind && this.held.index === index;
  }

  private getPlace(): BoxPlace {
    return this.column < PARTY_COLUMNS
      ? { kind: "party", index: this.partyIndex }
      : { kind: "box", index: this.boxIndex };
  }

  protected draw(): void {
    this.page = Math.min(this.page, this.pageCount - 1);
    this.drawHeaders();
    this.drawGrid(PARTY, PARTY_COLUMNS, 0, 0xf0a868, 0xf8d0a0, index => this.getPartyMember(index));
    this.drawGrid(BOX, BOX_COLUMNS, PARTY_COLUMNS, 0x78c078, 0xb0e0a0, index => this.getBoxed(this.boxOffset + index));
    this.drawDetails();
    BUTTONS.forEach(({ x, y, width, label }, index) => {
      this.button(x, y, width, label, this.row === BUTTON_ROW && this.column === index);
    });
  }

  private drawHeaders(): void {
    const partySize = globalScene.getPlayerParty().length;
    this.panel(PARTY.x, 2, 90, 16, 0xc05828, 0x181828);
    this.text(PARTY.x + 45, 10, `Party ${partySize}/${PLAYER_PARTY_MAX_SIZE}`, 60, TextStyle.MESSAGE).setOrigin(0.5);
    this.panel(BOX.x, 2, 220, 16, 0x287848, 0x181828);
    const title = `Box ${this.page + 1}   (${this.session.livingBox.length} Pokemon)`;
    this.text(BOX.x + 110, 10, title, 60, TextStyle.MESSAGE).setOrigin(0.5);
    if (this.pageCount > 1) {
      this.image(BOX.x + 8, 10, "cursor_reverse");
      this.image(BOX.x + 212, 10, "cursor");
    }
  }

  private drawGrid(
    origin: { x: number; y: number },
    columns: number,
    firstColumn: number,
    fill: number,
    light: number,
    getOccupant: (index: number) => Occupant | null,
  ): void {
    this.panel(origin.x, origin.y, columns * CELL.width + 2, ROWS * CELL.height + 2, fill, 0x181828);
    for (let index = 0; index < columns * ROWS; index++) {
      const x = origin.x + 1 + (index % columns) * CELL.width;
      const y = origin.y + 1 + Math.floor(index / columns) * CELL.height;
      const isSelected = this.column === firstColumn + (index % columns) && this.row === Math.floor(index / columns);
      this.panel(
        x + 1,
        y + 1,
        CELL.width - 2,
        CELL.height - 2,
        isSelected ? 0xf8f8f8 : light,
        isSelected ? 0xf83838 : fill,
      );

      const occupant = getOccupant(index);
      if (!occupant) {
        continue;
      }
      const icon = this.add(addSpeciesIcon(x + CELL.width / 2, y + 10, occupant.speciesId, occupant.look));
      icon.setScale(0.75);
      const isParty = firstColumn === 0;
      if (this.isHeld({ kind: isParty ? "party" : "box", index: isParty ? index : this.boxOffset + index })) {
        icon.setAlpha(0.35);
      } else if (isSelected) {
        globalScene.tweens.add({ targets: icon, y: y + 8.5, duration: 220, yoyo: true, repeat: -1 });
      }
      this.label(x + CELL.width / 2, y + 21, occupant.name, 48).setOrigin(0.5, 0);
      this.label(x + CELL.width / 2, y + 28, `Lv.${occupant.level}`, 48).setOrigin(0.5, 0);
      const held = getPokelockeHeldItemSlot(this.session, occupant.id);
      if (held) {
        this.image(x + CELL.width - 7, y + 17, "items", getItemFrame(held.itemId)).setScale(0.3);
      }
      if (getNewMoves(this.session, occupant.id).length > 0) {
        this.label(x + 3, y + 2, "NEW", 42).setColor("#d02020");
      }
    }
  }

  /** Dark text for the light cells. */
  private label(x: number, y: number, content: string, size: number): Phaser.GameObjects.Text {
    return this.text(x, y, content, size, TextStyle.WINDOW_ALT).setColor("#303040").setShadowColor("#d0d8c8");
  }

  private drawDetails(): void {
    this.add(addWindow(2, 137, 222, 41));
    const occupant = this.getSelected();
    const mover = this.held && this.getOccupant(this.held);
    if (mover && this.row !== BUTTON_ROW) {
      this.text(10, 144, this.describeMove(mover.name, occupant?.name), 60).setWordWrapWidth(1240);
      return;
    }
    if (!occupant) {
      const isTraining = this.row === BUTTON_ROW && this.column === 0;
      const hint = isTraining
        ? `Rare Candies are free: raise the whole party to Lv. ${this.session.currentLevelCap}.`
        : this.row === BUTTON_ROW
          ? "Back to town."
          : "An empty space.";
      this.text(10, 144, hint, 60).setWordWrapWidth(1240);
      return;
    }
    const { type1, type2 } =
      getPokemonSpecies(occupant.speciesId).forms[occupant.look.formIndex ?? 0]
      ?? getPokemonSpecies(occupant.speciesId);
    const types = [type1, type2].filter(type => type !== null).map(getTypeName);
    const held = getPokelockeHeldItemSlot(this.session, occupant.id);
    const newMoves = getNewMoves(this.session, occupant.id).length;
    this.text(10, 142, `${occupant.name}  Lv. ${occupant.level}`, 66, TextStyle.SUMMARY_GOLD);
    this.text(10, 153, `${types.join("/")}   ${occupant.health}`, 54);
    this.text(10, 163, `Held: ${held ? getPokelockeItemLabel(held.itemId) : "nothing"}`, 54);
    if (newMoves > 0) {
      const label = `${newMoves} new move${newMoves > 1 ? "s" : ""}!`;
      this.text(216, 142, label, 60, TextStyle.SUMMARY_GREEN).setOrigin(1, 0);
    }
  }

  private describeMove(mover: string, other: string | undefined): string {
    const to = this.getPlace();
    if (this.isHeld(to)) {
      return `Where should ${mover} go?`;
    }
    const action = other ? `Swap ${mover} with ${other}.` : `Move ${mover} to the ${to.kind}.`;
    // Whoever leaves the party hands in its item.
    const partyPlace = to.kind === "party" ? to : this.held;
    const leaving = partyPlace && this.held?.kind !== to.kind ? this.getOccupant(partyPlace) : null;
    const item = leaving && getPokelockeHeldItemSlot(this.session, leaving.id);
    return item ? `${action} The ${getPokelockeItemLabel(item.itemId)} goes to your bag.` : action;
  }

  private getSelected(): Occupant | null {
    return this.row === BUTTON_ROW ? null : this.getOccupant(this.getPlace());
  }

  private getOccupant({ kind, index }: BoxPlace): Occupant | null {
    return kind === "party" ? this.getPartyMember(index) : this.getBoxed(index);
  }

  private get partyIndex(): number {
    return this.row * PARTY_COLUMNS + this.column;
  }

  private get boxIndex(): number {
    return this.boxOffset + this.row * BOX_COLUMNS + this.column - PARTY_COLUMNS;
  }

  private getPartyMember(index: number): Occupant | null {
    const pokemon = globalScene.getPlayerParty().at(index);
    return pokemon
      ? {
          id: pokemon.id,
          name: pokemon.getNameToRender(),
          level: pokemon.level,
          speciesId: pokemon.species.speciesId,
          look: getLook(pokemon),
          health: `HP ${pokemon.hp}/${pokemon.getMaxHp()}`,
        }
      : null;
  }

  private getBoxed(index: number): Occupant | null {
    const data = this.session.livingBox.at(index);
    return data
      ? {
          id: data.id,
          name: getSavedName(data),
          level: data.level,
          speciesId: data.species,
          look: getLook(data),
          health: `HP ${data.hp}/${data.stats[0]}`,
        }
      : null;
  }

  protected press(button: Button): boolean {
    const isOnButtons = this.row === BUTTON_ROW;
    switch (button) {
      case Button.ACTION:
        return this.confirm();
      case Button.CANCEL:
        if (this.held) {
          this.release();
          this.refresh();
          return true;
        }
        this.finish({ kind: "back" });
        return true;
      case Button.UP:
        if (isOnButtons) {
          return this.column === 1 ? this.moveTo(0, BUTTON_ROW) : this.moveTo(COLUMNS - 1, ROWS - 1);
        }
        return this.row > 0 && this.moveTo(this.column, this.row - 1);
      case Button.DOWN:
        if (isOnButtons) {
          return this.column === 0 && this.moveTo(1, BUTTON_ROW);
        }
        return this.row === ROWS - 1 ? this.moveTo(0, BUTTON_ROW) : this.moveTo(this.column, this.row + 1);
      case Button.LEFT:
        if (isOnButtons) {
          return this.moveTo(PARTY_COLUMNS - 1, ROWS - 1);
        }
        return this.column === 0 ? this.turnPage(-1) : this.moveTo(this.column - 1, this.row);
      case Button.RIGHT:
        if (isOnButtons) {
          return false;
        }
        return this.column === COLUMNS - 1 ? this.turnPage(1) : this.moveTo(this.column + 1, this.row);
      default:
        return false;
    }
  }

  private confirm(): boolean {
    if (this.row === BUTTON_ROW) {
      this.finish({ kind: this.column === 0 ? "trainAll" : "back" });
      return true;
    }
    if (this.held) {
      return this.drop();
    }
    if (!this.getSelected()) {
      return false;
    }
    this.finish(this.getPlace());
    return true;
  }

  private moveTo(column: number, row: number): boolean {
    this.column = column;
    this.row = row;
    this.refresh();
    return true;
  }

  private turnPage(step: number): boolean {
    if (this.pageCount === 1) {
      return false;
    }
    this.page = (this.page + this.pageCount + step) % this.pageCount;
    this.refresh();
    return true;
  }

  private getCells(): Hotspot[] {
    const cells: Hotspot[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const isParty = column < PARTY_COLUMNS;
        cells.push({
          x: (isParty ? PARTY.x : BOX.x - PARTY_COLUMNS * CELL.width) + 1 + column * CELL.width,
          y: PARTY.y + 1 + row * CELL.height,
          width: CELL.width,
          height: CELL.height,
          selected: this.column === column && this.row === row,
          select: () => this.moveTo(column, row),
        });
      }
    }
    return cells;
  }

  public getHotspots(): Hotspot[] {
    const buttons = BUTTONS.map(({ x, y, width }, index) => ({
      x,
      y,
      width,
      height: 15,
      selected: this.row === BUTTON_ROW && this.column === index,
      select: () => this.moveTo(index, BUTTON_ROW),
    }));
    const pages = [-1, 1].map(step => ({
      x: step < 0 ? BOX.x : BOX.x + 200,
      y: 2,
      width: 20,
      height: 16,
      selected: false,
      select: () => this.turnPage(step),
      direct: true,
    }));
    return [...this.getCells(), ...buttons, ...pages];
  }
}

function getLook(pokemon: { gender: Gender; formIndex: number; shiny: boolean; variant: number }): IconLook {
  const { gender, formIndex, shiny, variant } = pokemon;
  return { female: gender === Gender.FEMALE, formIndex, shiny, variant };
}
