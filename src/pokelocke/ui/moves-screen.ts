/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { initMoveAnim, loadMoveAnimAssets } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import { SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import { Button } from "#enums/buttons";
import { MoveCategory } from "#enums/move-category";
import type { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { getSpareMoves } from "#pokelocke/rules/move-pool";
import { describePokemon } from "#pokelocke/ui/format";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";

const MOVE_SLOTS = 4;
const ROWS = 6;
const ROW_HEIGHT = 18;
const KNOWN = { x: 4, y: 26, width: 150 };
const SPARE = { x: 162, y: 26, width: 150 };

type Side = "known" | "spare";
interface Position {
  side: Side;
  index: number;
}

/**
 * Swap moves the way held items are transferred: pick one move, then the one to trade places with.
 * Resolves once the player is done.
 */
export class MovesScreen extends PokelockeScreen<void> {
  private cursor: Position = { side: "known", index: 0 };
  /** The move picked up first, waiting for a partner. */
  private held: Position | null = null;
  private scroll = 0;
  private spare: MoveId[] = [];

  constructor(
    private readonly pokemon: PlayerPokemon,
    private readonly newMoves: readonly MoveId[],
  ) {
    super("moves");
    this.root.add(globalScene.add.rectangle(0, 0, 320, 180, 0x584890).setOrigin(0));
    for (let y = 0; y < 180; y += 12) {
      this.root.add(globalScene.add.rectangle(0, y, 320, 6, 0x605098).setOrigin(0));
    }
    this.updateSpare();
    if (newMoves.length > 0) {
      this.cursor = { side: "spare", index: 0 };
    }
  }

  /** New moves come first. */
  private updateSpare(): void {
    const spare = getSpareMoves(this.pokemon);
    this.spare = [
      ...spare.filter(moveId => this.newMoves.includes(moveId)),
      ...spare.filter(moveId => !this.newMoves.includes(moveId)),
    ];
  }

  protected draw(): void {
    const { pokemon, cursor } = this;
    if (cursor.side === "spare") {
      this.scroll = Phaser.Math.Clamp(this.scroll, Math.max(cursor.index - ROWS + 1, 0), cursor.index);
    }

    this.panel(0, 0, 320, 21, 0x302858, 0x181828);
    this.image(9, 11, "cursor_reverse");
    const { speciesId } = pokemon.species;
    this.add(addSpeciesIcon(32, 9, speciesId, { formIndex: pokemon.formIndex }).setScale(0.8));
    this.text(50, 5, describePokemon(pokemon), 66, TextStyle.SUMMARY_GOLD);
    this.text(SPARE.x, 6, `Can switch in (${this.spare.length})`, 60, TextStyle.MESSAGE);

    this.panel(KNOWN.x - 2, KNOWN.y - 2, KNOWN.width + 4, ROWS * ROW_HEIGHT + 3, 0x403070, 0x181828);
    this.panel(SPARE.x - 2, SPARE.y - 2, SPARE.width + 4, ROWS * ROW_HEIGHT + 3, 0x403070, 0x181828);
    for (let index = 0; index < MOVE_SLOTS; index++) {
      this.drawMove({ side: "known", index }, KNOWN, index);
    }
    this.text(
      KNOWN.x + 4,
      KNOWN.y + MOVE_SLOTS * ROW_HEIGHT + 5,
      this.getHint(),
      54,
      TextStyle.MESSAGE,
    ).setWordWrapWidth(850);
    for (let row = 0; row < Math.min(ROWS, this.spare.length); row++) {
      this.drawMove({ side: "spare", index: this.scroll + row }, SPARE, row);
    }
    if (this.spare.length === 0) {
      this.text(SPARE.x + SPARE.width / 2, 74, "Nothing else learned yet", 54, TextStyle.MESSAGE).setOrigin(0.5);
    }
    if (this.scroll + ROWS < this.spare.length) {
      this.image(SPARE.x + SPARE.width - 6, SPARE.y + ROWS * ROW_HEIGHT - 5, "cursor").setAngle(90);
    }
    if (this.scroll > 0) {
      this.image(SPARE.x + SPARE.width - 6, SPARE.y + 5, "cursor").setAngle(-90);
    }
    this.drawDetails();
  }

  private getHint(): string {
    if (this.held) {
      return `Trade ${allMoves[this.getMove(this.held)!].name} for which move?`;
    }
    return "Pick a move, then the one to trade it with.";
  }

  private drawMove(position: Position, area: { x: number; y: number; width: number }, row: number): void {
    const y = area.y + row * ROW_HEIGHT;
    const isSelected = isSame(position, this.cursor);
    const isHeld = isSame(position, this.held);
    const fill = isHeld ? 0xd87830 : isSelected ? 0x7868c8 : 0x504080;
    this.panel(area.x, y, area.width, ROW_HEIGHT - 2, fill, isSelected ? 0xf8d858 : 0x302858);

    const moveId = this.getMove(position);
    if (moveId === null) {
      this.text(area.x + 6, y + 3, "-", 60, TextStyle.MESSAGE);
      return;
    }
    const move = allMoves[moveId];
    this.image(area.x + 16, y + 8, getLocalizedSpriteKey("types"), PokemonType[move.type].toLowerCase()).setScale(0.7);
    this.text(area.x + 34, y + 3, move.name, 60, TextStyle.MESSAGE);
    if (this.newMoves.includes(moveId) && position.side === "spare") {
      this.text(area.x + area.width - 5, y + 4, "NEW", 48, TextStyle.SUMMARY_GREEN).setOrigin(1, 0);
    }
  }

  private drawDetails(): void {
    this.add(addWindow(2, 137, 316, 41));
    const moveId = this.getMove(this.cursor);
    if (moveId === null) {
      this.text(10, 144, "An empty slot.", 60);
      return;
    }
    const move = allMoves[moveId];
    this.image(22, 148, "categories", MoveCategory[move.category].toLowerCase());
    const show = (value: number) => (value > 0 ? `${value}` : "---");
    this.text(
      40,
      142,
      `Power ${show(move.power)}   Accuracy ${show(move.accuracy)}   PP ${move.pp}`,
      60,
      TextStyle.SUMMARY_GOLD,
    );
    this.text(10, 155, move.effect, 54).setWordWrapWidth(1790);
  }

  private getMove({ side, index }: Position): MoveId | null {
    return (side === "known" ? this.pokemon.moveset[index]?.moveId : this.spare[index]) ?? null;
  }

  protected press(button: Button): boolean {
    const { side, index } = this.cursor;
    const count = side === "known" ? MOVE_SLOTS : this.spare.length;
    switch (button) {
      case Button.ACTION:
        return this.confirm();
      case Button.CANCEL:
        if (this.held) {
          this.held = null;
          this.refresh();
        } else {
          this.finish();
        }
        return true;
      case Button.UP:
        return this.moveTo({ side, index: (index + count - 1) % count });
      case Button.DOWN:
        return this.moveTo({ side, index: (index + 1) % count });
      case Button.LEFT:
        return side === "spare" && this.moveTo({ side: "known", index: Math.min(index - this.scroll, MOVE_SLOTS - 1) });
      case Button.RIGHT:
        return (
          side === "known"
          && this.spare.length > 0
          && this.moveTo({ side: "spare", index: Math.min(this.scroll + index, this.spare.length - 1) })
        );
      default:
        return false;
    }
  }

  private confirm(): boolean {
    const { held, cursor } = this;
    if (!held) {
      // An empty slot can only be the target of a swap.
      if (this.getMove(cursor) === null) {
        return false;
      }
      this.held = { ...cursor };
      this.jumpToOtherSide();
      return true;
    }
    this.held = null;
    if (!isSame(held, cursor)) {
      this.trade(held, cursor);
    }
    this.refresh();
    return true;
  }

  /** Save the player a button press, since the partner is almost always on the other side. */
  private jumpToOtherSide(): void {
    if (this.cursor.side === "spare") {
      this.cursor = { side: "known", index: Math.min(this.pokemon.moveset.length, MOVE_SLOTS - 1) };
    } else if (this.spare.length > 0) {
      this.cursor = { side: "spare", index: this.scroll };
    }
    this.refresh();
  }

  private trade(from: Position, to: Position): void {
    const { moveset } = this.pokemon;
    if (from.side === "known" && to.side === "known") {
      if (moveset[from.index] && moveset[to.index]) {
        [moveset[from.index], moveset[to.index]] = [moveset[to.index], moveset[from.index]];
      }
      return;
    }
    if (from.side === to.side) {
      // Two spare moves have nothing to trade, so the second one is picked up instead.
      this.held = to;
      return;
    }
    const slot = from.side === "known" ? from.index : to.index;
    const moveId = this.getMove(from.side === "spare" ? from : to);
    if (moveId === null) {
      return;
    }
    // Slots fill up from the top.
    this.pokemon.setMove(Math.min(slot, moveset.length), moveId);
    void initMoveAnim(moveId).then(() => loadMoveAnimAssets([moveId], true));
    globalScene.triggerPokemonFormChange(this.pokemon, SpeciesFormChangeMoveLearnedTrigger);
    this.updateSpare();
    if (this.cursor.side === "spare") {
      this.cursor.index = Phaser.Math.Clamp(this.cursor.index, 0, Math.max(this.spare.length - 1, 0));
      if (this.spare.length === 0) {
        this.cursor = { side: "known", index: 0 };
      }
    }
    this.scroll = Math.min(this.scroll, Math.max(this.spare.length - ROWS, 0));
  }

  public override get isScrollable(): boolean {
    return true;
  }

  public override scrollBy(rows: number): void {
    const scroll = Phaser.Math.Clamp(this.scroll + rows, 0, Math.max(this.spare.length - ROWS, 0));
    if (scroll === this.scroll) {
      return;
    }
    this.scroll = scroll;
    const { side, index } = this.cursor;
    if (side === "spare") {
      this.cursor = { side, index: Phaser.Math.Clamp(index, scroll, scroll + ROWS - 1) };
    }
    this.refresh();
  }

  private moveTo(position: Position): boolean {
    this.cursor = position;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const toHotspot = (position: Position, area: typeof KNOWN, row: number): Hotspot => ({
      ...area,
      y: area.y + row * ROW_HEIGHT,
      height: ROW_HEIGHT,
      selected: isSame(position, this.cursor),
      select: () => this.moveTo(position),
    });
    const known = Array.from({ length: MOVE_SLOTS }, (_, row) => toHotspot({ side: "known", index: row }, KNOWN, row));
    const spare = this.spare
      .slice(this.scroll, this.scroll + ROWS)
      .map((_, row) => toHotspot({ side: "spare", index: this.scroll + row }, SPARE, row));
    const back = { x: 0, y: 0, width: 150, height: 21, selected: true, select: () => {}, confirm: () => this.finish() };
    return [...known, ...spare, back];
  }
}

function isSame(a: Position, b: Position | null): boolean {
  return a.side === b?.side && a.index === b.index;
}
