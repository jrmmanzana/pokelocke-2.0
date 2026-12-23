/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getGenderColor, getGenderSymbol } from "#data/gender";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { hasPokelockeOccupiedHeldItemSlot } from "#pokelocke/items/held-item-bridge";
import { hasEgg } from "#pokelocke/run/living-box";
import { addPokemonIcon, getItemFrame } from "#pokelocke/ui/icons";
import { addTextObject } from "#ui/text";
import type { Hotspot } from "#ui/utils/hotspots";

const TILE = { width: 25, height: 12 };
const TILE_SPACING = 13.4;
/** In a double battle, the box of the second opponent takes the place of the column, so the team moves below it. */
const GRID = { columns: 2, spacing: 26.6, y: 29 };
/** The same places once the column is folded out, with room for names and numbers. */
const WIDE_TILE = { single: 96, double: 86, gap: 2 };
const ARROW = { width: 8, height: 17 };
const HP_BAR = { x: 21, y: 1.5, width: 2, height: 9 };

export const STATUS_COLORS: Partial<Record<StatusEffect, number>> = {
  [StatusEffect.POISON]: 0xb060d0,
  [StatusEffect.TOXIC]: 0x8038a8,
  [StatusEffect.PARALYSIS]: 0xf8d030,
  [StatusEffect.SLEEP]: 0xa0a0b0,
  [StatusEffect.FREEZE]: 0x78d0f0,
  [StatusEffect.BURN]: 0xf07830,
};

function getHpColor(ratio: number): number {
  return ratio > 0.5 ? 0x38b858 : ratio > 0.25 ? 0xe0a020 : 0xe04838;
}

/** @returns The id of what a Pokemon is holding, unless it was used up or lost in the current battle */
export function getHeldItem(pokemon: PlayerPokemon): string | undefined {
  const { pokelocke } = globalScene;
  const itemId = pokelocke && getPokelockeHeldItemSlot(pokelocke, pokemon.id)?.itemId;
  // The slots are only brought up to date after a battle.
  const isInBattle = pokelocke && pokelocke.progress.settledBattleIndex < pokelocke.progress.nextBattleIndex;
  return itemId && (!isInBattle || hasPokelockeOccupiedHeldItemSlot(pokemon)) ? itemId : undefined;
}

/**
 * The player's team down the side of the battle: who is left, how healthy they are, and who is fighting.
 * An arrow next to it folds out their names, levels and HP.
 */
export class TeamColumn extends Phaser.GameObjects.Container {
  /** Switching reorders the party, but everyone keeps their place here for the whole battle. */
  private order: number[] = [];
  private battleIndex = -1;
  /** What is drawn at the moment. */
  private drawn = "";
  private isExpanded = false;
  /** Where the arrow is, from the top left corner of the column. */
  private arrow = { x: 0, y: 0 };

  /** @param canExpand - Whether to show the arrow that folds the column out */
  constructor(
    x: number,
    y: number,
    private readonly canExpand = false,
  ) {
    super(globalScene, x, y);
  }

  /**
   * Fold the column out or back in if its arrow was clicked.
   * @param x - Distance of the click from the left edge of the column
   * @param y - Distance of the click from its top
   * @returns Whether that was the arrow
   */
  public clickArrow(x: number, y: number): boolean {
    // A little more than what is drawn, since it is small
    const isOnArrow =
      x >= this.arrow.x - 1
      && x < this.arrow.x + ARROW.width + 4
      && y >= this.arrow.y - 4
      && y < this.arrow.y + ARROW.height + 4;
    if (!this.canExpand || !this.visible || !isOnArrow) {
      return false;
    }
    this.isExpanded = !this.isExpanded;
    return true;
  }

  /** The arrow as something to click on a screen that this column is on. Goes above everything else there. */
  public getArrowHotspot(): Hotspot {
    return {
      x: this.x + this.arrow.x - 1,
      y: this.y + this.arrow.y - 4,
      width: ARROW.width + 5,
      height: ARROW.height + 8,
      selected: false,
      direct: true,
      select: () => {
        this.isExpanded = !this.isExpanded;
        this.sync(this.battleIndex);
      },
    };
  }

  /**
   * Redraw if anything about the team changed. Cheap enough to call on every frame.
   * @param isDouble - Whether to leave room for a second opponent
   */
  public sync(battleIndex: number, isDouble = false): void {
    const party = globalScene.getPlayerParty();
    if (battleIndex !== this.battleIndex || party.some(({ id }) => !this.order.includes(id))) {
      this.battleIndex = battleIndex;
      this.order = party.map(({ id }) => id);
    }
    const team = this.order
      .map(id => party.find(pokemon => pokemon.id === id))
      .filter(pokemon => pokemon !== undefined);
    const members = team
      .map(p =>
        [
          p.id,
          p.getNameToRender(),
          p.level,
          p.species.speciesId,
          p.formIndex,
          p.hp,
          p.getMaxHp(),
          p.status?.effect,
          p.isOnField(),
          getHeldItem(p),
        ].join(),
      )
      .join(";");
    const isWithEgg = !!globalScene.pokelocke && hasEgg(globalScene.pokelocke);
    const state = `${isDouble}|${this.isExpanded}|${isWithEgg}|${members}`;
    if (state !== this.drawn) {
      this.drawn = state;
      this.removeAll(true);
      const columns = isDouble ? GRID.columns : 1;
      const top = isDouble ? GRID.y : 0;
      const wideWidth = isDouble ? WIDE_TILE.double : WIDE_TILE.single;
      const [width, spacing] = this.isExpanded ? [wideWidth, wideWidth + WIDE_TILE.gap] : [TILE.width, GRID.spacing];
      team.forEach((pokemon, index) => {
        const left = (index % columns) * spacing;
        const y = top + Math.floor(index / columns) * TILE_SPACING;
        if (this.isExpanded) {
          this.drawWideTile(pokemon, left, y, width);
        } else {
          this.drawTile(pokemon, left, y);
        }
      });
      if (isWithEgg) {
        const y = top + Math.floor(team.length / columns) * TILE_SPACING;
        this.drawEgg((team.length % columns) * spacing, y, width);
      }
      if (this.canExpand && team.length > 0) {
        const height = Math.ceil(team.length / columns) * TILE_SPACING;
        const usedColumns = Math.min(team.length, columns);
        this.drawArrow((usedColumns - 1) * spacing + width + 1, top + (height - ARROW.height) / 2);
      }
    }
  }

  private drawEgg(left: number, y: number, width: number): void {
    this.add([
      globalScene.add.rectangle(left, y, width, TILE.height, 0x282838, 0.8).setOrigin(0).setStrokeStyle(1, 0x181828),
      globalScene.add.image(left + width / 2, y + TILE.height / 2, "egg_icons", "egg_0").setScale(0.4),
    ]);
  }

  private drawArrow(x: number, y: number): void {
    this.arrow = { x, y };
    const { width, height } = ARROW;
    this.add([
      globalScene.add.rectangle(x, y, width, height, 0x282838, 0.8).setOrigin(0).setStrokeStyle(1, 0x181828),
      globalScene.add
        .image(x + width / 2, y + height / 2, "pokelocke_skin", "pokelocke_arrow")
        .setScale(this.isExpanded ? -1 : 1, 1),
    ]);
  }

  private drawPlate(pokemon: PlayerPokemon, left: number, y: number, width: number): void {
    const isFainted = pokemon.hp <= 0;
    const isFighting = pokemon.isOnField() && !isFainted;
    this.add(
      globalScene.add
        .rectangle(left, y, width, TILE.height, isFainted ? 0x402028 : isFighting ? 0x405890 : 0x282838, 0.8)
        .setOrigin(0)
        .setStrokeStyle(1, isFighting ? 0xf8d858 : 0x181828),
    );
  }

  private drawIcon(pokemon: PlayerPokemon, x: number, y: number): void {
    const icon = addPokemonIcon(x, y, pokemon).setScale(0.5);
    if (pokemon.hp <= 0) {
      icon.setTint(0x606070).setAlpha(0.7);
    }
    this.add(icon);
  }

  /** Name and HP on the left, then the icon, and the level above the held item on the right. */
  private drawWideTile(pokemon: PlayerPokemon, left: number, y: number, width: number): void {
    const isFainted = pokemon.hp <= 0;
    this.drawPlate(pokemon, left, y, width);
    const label = (x: number, middle: number, content: string, size: number) => {
      const text = addTextObject(left + x, y + middle, content, TextStyle.MESSAGE, { fontSize: `${size}px` });
      this.add(text.setOrigin(0, 0.5));
      return text;
    };
    const barWidth = width - 50;
    const name = label(3, 3.2, pokemon.getNameToRender(), 40);
    name.setScale(Math.min(name.scaleX, (name.scaleX * barWidth) / name.displayWidth), name.scaleY);

    const ratio = pokemon.getHpRatio(true);
    const bar = (w: number, color: number) => globalScene.add.rectangle(left + 3, y + 6.6, w, 4.8, color).setOrigin(0);
    this.add([bar(barWidth, 0x101018), bar(isFainted ? 0 : Math.max(barWidth * ratio, 1), getHpColor(ratio))]);
    label(barWidth + 2, 8.9, `${pokemon.hp}/${pokemon.getMaxHp()}`, 34).setOrigin(1, 0.5);

    this.drawIcon(pokemon, left + barWidth + 15, y + TILE.height / 2 - 1);
    const statusColor = STATUS_COLORS[pokemon.status?.effect ?? StatusEffect.NONE];
    if (statusColor !== undefined && !isFainted) {
      this.add(globalScene.add.rectangle(left + barWidth + 5, y + TILE.height - 4.5, 3, 3, statusColor).setOrigin(0));
    }

    const gender = label(width - 2, 3.2, getGenderSymbol(pokemon.gender), 40).setOrigin(1, 0.5);
    gender.setColor(getGenderColor(pokemon.gender)).setShadowColor(getGenderColor(pokemon.gender, true));
    label(width - 8, 3.2, `Lv.${pokemon.level}`, 36).setOrigin(1, 0.5);
    const heldItem = getHeldItem(pokemon);
    if (heldItem && !isFainted) {
      const item = globalScene.add.image(left + width - 7, y + 8.6, "items", getItemFrame(heldItem)).setScale(0.26);
      this.add([globalScene.add.rectangle(left + width - 13, y + 5.8, 12.5, 5.8, 0x2890c8, 0.9).setOrigin(0), item]);
    }
  }

  private drawTile(pokemon: PlayerPokemon, left: number, y: number): void {
    const isFainted = pokemon.hp <= 0;
    this.drawPlate(pokemon, left, y, TILE.width);
    this.drawIcon(pokemon, left + 10, y + TILE.height / 2 - 1);

    const heldItem = getHeldItem(pokemon);
    if (heldItem && !isFainted) {
      this.add(globalScene.add.image(left + 16, y + TILE.height - 3.5, "items", getItemFrame(heldItem)).setScale(0.24));
    }

    const ratio = pokemon.getHpRatio(true);
    const { width, height } = HP_BAR;
    const x = left + HP_BAR.x;
    const bottom = y + HP_BAR.y + height;
    this.add([
      globalScene.add.rectangle(x, bottom, width, height, 0x101018).setOrigin(0, 1),
      globalScene.add
        .rectangle(x, bottom, width, isFainted ? 0 : Math.max(height * ratio, 1), getHpColor(ratio))
        .setOrigin(0, 1),
    ]);
    const statusColor = STATUS_COLORS[pokemon.status?.effect ?? StatusEffect.NONE];
    if (statusColor !== undefined && !isFainted) {
      this.add(globalScene.add.rectangle(left + 1.5, y + TILE.height - 4.5, 3, 3, statusColor).setOrigin(0));
    }
  }
}
