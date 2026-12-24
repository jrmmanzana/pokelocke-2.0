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
import { getPartyLimit, hasEgg } from "#pokelocke/run/living-box";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { getSavedName } from "#pokelocke/ui/format";
import { addSpeciesIcon, type IconLook } from "#pokelocke/ui/icons";
import { getTypeName } from "#pokelocke/ui/menu";
import { type Area, createDarkButton, createPartyCard, createPlate, getSmallCardArea } from "#pokelocke/ui/party-card";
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

const PARTY = { columns: 2, rows: 3, x: 3, width: 115 };
/** Keep the size in step with `box_wallpaper` in `generate_skin.py`. */
const BOX = { columns: 6, rows: 5, x: 124, y: 19, width: 192, height: 118 };
const CELL = { width: BOX.width / BOX.columns, height: BOX.height / BOX.rows };
const HEADER = { y: 2, height: 15, arrowWidth: 24 };
const BOX_SIZE = BOX.columns * BOX.rows;
const BUTTONS = [
  { x: 228, y: 142, width: 88, height: 16, label: "Candy for all" },
  { x: 228, y: 161, width: 88, height: 16, label: "Back" },
] as const;

type Side = "party" | "box" | "buttons";

/** The storage system: the party on the left, and the box as a field of grass on the right. */
export class BoxScreen extends PokelockeScreen<BoxChoice> {
  private side: Side = "party";
  /** Place in the party, on the current page of the box or among the buttons. */
  private index = 0;
  private page = 0;
  /** The Pokemon being moved, if any. */
  private held: BoxPlace | null = null;
  /** Follows the mouse while a Pokemon is dragged. */
  private ghost: Phaser.GameObjects.Container | null = null;
  /** The page arrow under a dragged Pokemon, which turns the page once. */
  private draggedOver: Hotspot | null = null;

  constructor(private readonly session: PokelockeSessionData) {
    super("box");
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
  }

  private get pageCount(): number {
    return Math.max(Math.ceil(this.session.livingBox.length / BOX_SIZE), 1);
  }

  private get boxOffset(): number {
    return this.page * BOX_SIZE;
  }

  /** Pick a Pokemon up, so that the next place chosen is where it goes. */
  /** Places may have moved, so whoever was picked up is put down again. */
  public override onTeamChange(): void {
    this.held = null;
    this.refresh();
  }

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

  /** Only means something while the cursor is not on a button. */
  private getPlace(): BoxPlace {
    return this.side === "party"
      ? { kind: "party", index: this.index }
      : { kind: "box", index: this.boxOffset + this.index };
  }

  // #region Drawing

  protected draw(): void {
    this.page = Math.min(this.page, this.pageCount - 1);
    this.drawParty();
    this.drawBox();
    this.drawDetails();
    BUTTONS.forEach((button, index) => {
      this.add(createDarkButton(button, button.label, this.isAt("buttons", index), index === 1));
    });
  }

  private isAt(side: Side, index: number): boolean {
    return this.side === side && this.index === index;
  }

  private drawParty(): void {
    const party = globalScene.getPlayerParty();
    const { x, width } = PARTY;
    this.panel(x, HEADER.y, width, HEADER.height, 0x32375a, 0x101018);
    const title = `Party ${party.length}/${getPartyLimit(this.session)}`;
    this.text(x + width / 2, HEADER.y + 7, title, 60, TextStyle.MESSAGE).setOrigin(0.5);

    for (let index = 0; index < PLAYER_PARTY_MAX_SIZE; index++) {
      const area = getSmallCardArea(index);
      const isSelected = this.isAt("party", index);
      const pokemon = party.at(index);
      if (!pokemon) {
        const isEgg = index === PLAYER_PARTY_MAX_SIZE - 1 && hasEgg(this.session);
        this.add(createPlate(area, isSelected ? "_sel" : "")).setAlpha(isSelected ? 0.8 : isEgg ? 0.6 : 0.35);
        if (isEgg) {
          const middle = area.y + area.height / 2;
          this.image(area.x + area.width / 2 - 14, middle, "egg_icons", "egg_0").setScale(0.7);
          this.text(area.x + area.width / 2 - 2, middle, "Egg", 60, TextStyle.MESSAGE).setOrigin(0, 0.5);
        }
        continue;
      }
      const isPicked = this.isHeld({ kind: "party", index });
      this.add(createPartyCard(area, pokemon, { isSelected, isPicked }));
      this.markNewMoves(area.x + 4, area.y + 1, pokemon.id);
    }
  }

  private drawBox(): void {
    const { x, y, width, height } = BOX;
    this.panel(x - 2, HEADER.y, width + 4, y + height - HEADER.y + 1, 0x4a4a4a, 0x181818);
    const { arrowWidth } = HEADER;
    const middle = HEADER.y + HEADER.height / 2;
    this.panel(x + arrowWidth, HEADER.y + 1, width - arrowWidth * 2, HEADER.height - 1, 0x94dee7, 0x39394a);
    const title = `Box ${this.page + 1}`;
    this.text(x + width / 2, middle - 0.5, title, 72, TextStyle.WINDOW_ALT)
      .setOrigin(0.5)
      .setShadowColor("#d8f8ff");
    const count = `${this.session.livingBox.length} in all`;
    this.text(x + width - arrowWidth - 4, middle, count, 44, TextStyle.WINDOW_ALT)
      .setOrigin(1, 0.5)
      .setShadowColor("#d8f8ff");
    for (const [arrowX, isFlipped] of [
      [x + arrowWidth / 2, false],
      [x + width - arrowWidth / 2, true],
    ] as const) {
      this.image(arrowX, middle, "pokelocke_skin", "pokelocke_chevrons")
        .setScale(isFlipped ? -1 : 1, 1)
        .setAlpha(this.pageCount > 1 ? 1 : 0.35);
    }

    this.image(x, y, "pokelocke_skin", "pokelocke_box_wallpaper").setOrigin(0);
    for (let index = 0; index < BOX_SIZE; index++) {
      const isSelected = this.isAt("box", index);
      const cell = this.getCellArea(index);
      const occupant = this.getBoxed(this.boxOffset + index);
      if (occupant) {
        const iconX = cell.x + cell.width / 2;
        const iconY = cell.y + cell.height / 2 - 1.5;
        const icon = this.add(addSpeciesIcon(iconX, iconY, occupant.speciesId, occupant.look)).setScale(0.8);
        if (this.isHeld({ kind: "box", index: this.boxOffset + index })) {
          icon.setAlpha(0.35);
        } else if (isSelected) {
          globalScene.tweens.add({ targets: icon, y: iconY - 1.5, duration: 220, yoyo: true, repeat: -1 });
        }
        this.markNewMoves(cell.x + 2, cell.y, occupant.id);
      }
      if (isSelected) {
        const { x: left, y: top, width: w, height: h } = cell;
        this.add(globalScene.add.nineslice(left, top, "pokelocke_skin", "pokelocke_corners", w, h, 8, 8, 8, 8)) //
          .setOrigin(0);
      }
    }
  }

  private getCellArea(index: number) {
    const { x, y, columns } = BOX;
    return { x: x + (index % columns) * CELL.width, y: y + Math.floor(index / columns) * CELL.height, ...CELL };
  }

  private markNewMoves(x: number, y: number, pokemonId: number): void {
    if (getNewMoves(this.session, pokemonId).length > 0) {
      this.text(x, y, "NEW", 40, TextStyle.MESSAGE).setColor("#ffe060");
    }
  }

  private drawDetails(): void {
    this.add(addWindow(2, 140, 222, 38));
    const occupant = this.getSelected();
    const mover = this.held && this.getOccupant(this.held);
    if (mover && this.side !== "buttons") {
      this.text(11, 147, this.describeMove(mover.name, occupant?.name), 60).setWordWrapWidth(1240);
      return;
    }
    if (!occupant) {
      const isTraining = this.isAt("buttons", 0);
      const hint = isTraining
        ? `Rare Candies are free: raise the whole party to Lv. ${this.session.currentLevelCap}.`
        : this.side === "buttons"
          ? "Back to town."
          : "An empty space.";
      this.text(11, 147, hint, 60).setWordWrapWidth(1240);
      return;
    }
    const { type1, type2 } =
      getPokemonSpecies(occupant.speciesId).forms[occupant.look.formIndex ?? 0]
      ?? getPokemonSpecies(occupant.speciesId);
    const types = [type1, type2].filter(type => type !== null).map(getTypeName);
    const held = getPokelockeHeldItemSlot(this.session, occupant.id);
    const newMoves = getNewMoves(this.session, occupant.id).length;
    this.heading(11, 144, `${occupant.name}  Lv. ${occupant.level}`);
    this.text(11, 155, `${types.join("/")}   ${occupant.health}`, 54);
    this.text(11, 164, `Held: ${held ? getPokelockeItemLabel(held.itemId) : "nothing"}`, 54);
    if (newMoves > 0) {
      const label = `${newMoves} new move${newMoves > 1 ? "s" : ""}!`;
      this.highlight(216, 145, label).setOrigin(1, 0);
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
    return this.side === "buttons" ? null : this.getOccupant(this.getPlace());
  }

  private getOccupant({ kind, index }: BoxPlace): Occupant | null {
    return kind === "party" ? this.getPartyMember(index) : this.getBoxed(index);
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

  // #endregion
  // #region Input

  protected press(button: Button): boolean {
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
    }
    if (this.side === "buttons") {
      return this.pressOnButtons(button);
    }

    const { columns, rows } = this.side === "party" ? PARTY : BOX;
    const column = this.index % columns;
    const row = Math.floor(this.index / columns);
    switch (button) {
      case Button.UP:
        return row > 0 && this.moveTo(this.side, this.index - columns);
      case Button.DOWN:
        return row < rows - 1 ? this.moveTo(this.side, this.index + columns) : this.moveTo("buttons", 0);
      case Button.LEFT:
        if (column > 0) {
          return this.moveTo(this.side, this.index - 1);
        }
        // Two rows of the party are about as high as three of the box.
        return this.side === "box"
          ? this.moveTo("party", Math.round(row / 2) * PARTY.columns + PARTY.columns - 1)
          : this.turnPage(-1);
      case Button.RIGHT:
        if (column < columns - 1) {
          return this.moveTo(this.side, this.index + 1);
        }
        return this.side === "party" ? this.moveTo("box", row * 2 * BOX.columns) : this.turnPage(1);
      default:
        return false;
    }
  }

  private pressOnButtons(button: Button): boolean {
    switch (button) {
      case Button.UP:
        return this.index > 0 ? this.moveTo("buttons", 0) : this.moveTo("box", BOX_SIZE - 1);
      case Button.DOWN:
        return this.index === 0 && this.moveTo("buttons", 1);
      case Button.LEFT:
        return this.moveTo("party", PLAYER_PARTY_MAX_SIZE - 1);
      default:
        return false;
    }
  }

  private confirm(): boolean {
    if (this.side === "buttons") {
      this.finish({ kind: this.index === 0 ? "trainAll" : "back" });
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

  private moveTo(side: Side, index: number): boolean {
    this.side = side;
    this.index = index;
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
    const toHotspot = (side: Side, index: number, area: Area): Hotspot => ({
      ...area,
      selected: this.isAt(side, index),
      select: () => this.moveTo(side, index),
    });
    return [
      ...Array.from({ length: PLAYER_PARTY_MAX_SIZE }, (_, index) =>
        toHotspot("party", index, getSmallCardArea(index)),
      ),
      ...Array.from({ length: BOX_SIZE }, (_, index) => toHotspot("box", index, this.getCellArea(index))),
    ];
  }

  public getHotspots(): Hotspot[] {
    const buttons = BUTTONS.map(({ x, y, width, height }, index) => ({
      x,
      y,
      width,
      height,
      selected: this.isAt("buttons", index),
      select: () => this.moveTo("buttons", index),
    }));
    const pages = [-1, 1].map(step => ({
      x: step < 0 ? BOX.x : BOX.x + BOX.width - HEADER.arrowWidth,
      y: HEADER.y,
      width: HEADER.arrowWidth,
      height: HEADER.height,
      selected: false,
      select: () => this.turnPage(step),
      direct: true,
    }));
    return [...this.getCells(), ...buttons, ...pages];
  }

  // #endregion
}

function getLook(pokemon: { gender: Gender; formIndex: number; shiny: boolean; variant: number }): IconLook {
  const { gender, formIndex, shiny, variant } = pokemon;
  return { female: gender === Gender.FEMALE, formIndex, shiny, variant };
}
