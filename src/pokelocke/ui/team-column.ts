/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { StatusEffect } from "#enums/status-effect";
import type { PlayerPokemon } from "#field/pokemon";
import { getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { hasPokelockeOccupiedHeldItemSlot } from "#pokelocke/items/held-item-bridge";
import { addPokemonIcon, getItemFrame } from "#pokelocke/ui/icons";

const TILE = { width: 25, height: 12 };
const TILE_SPACING = 13.4;
/** In a double battle, the box of the second opponent takes the place of the column, so the team moves below it. */
const GRID = { columns: 2, spacing: 26.6, y: 29 };
const HP_BAR = { x: 21, y: 1.5, width: 2, height: 9 };

export const STATUS_COLORS: Partial<Record<StatusEffect, number>> = {
  [StatusEffect.POISON]: 0xb060d0,
  [StatusEffect.TOXIC]: 0x8038a8,
  [StatusEffect.PARALYSIS]: 0xf8d030,
  [StatusEffect.SLEEP]: 0xa0a0b0,
  [StatusEffect.FREEZE]: 0x78d0f0,
  [StatusEffect.BURN]: 0xf07830,
};

/** @returns The id of what a Pokemon is holding, unless it was used up or lost in the current battle */
export function getHeldItem(pokemon: PlayerPokemon): string | undefined {
  const { pokelocke } = globalScene;
  const itemId = pokelocke && getPokelockeHeldItemSlot(pokelocke, pokemon.id)?.itemId;
  // The slots are only brought up to date after a battle.
  const isInBattle = pokelocke && pokelocke.progress.settledBattleIndex < pokelocke.progress.nextBattleIndex;
  return itemId && (!isInBattle || hasPokelockeOccupiedHeldItemSlot(pokemon)) ? itemId : undefined;
}

/** The player's team down the side of the battle: who is left, how healthy they are, and who is fighting. */
export class TeamColumn extends Phaser.GameObjects.Container {
  /** Switching reorders the party, but everyone keeps their place here for the whole battle. */
  private order: number[] = [];
  private battleIndex = -1;
  /** What is drawn at the moment. */
  private drawn = "";

  constructor(x: number, y: number) {
    super(globalScene, x, y);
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
    const state = `${isDouble}|${members}`;
    if (state !== this.drawn) {
      this.drawn = state;
      this.removeAll(true);
      team.forEach((pokemon, index) => {
        if (isDouble) {
          const { columns, spacing, y } = GRID;
          this.drawTile(pokemon, (index % columns) * spacing, y + Math.floor(index / columns) * TILE_SPACING);
        } else {
          this.drawTile(pokemon, 0, index * TILE_SPACING);
        }
      });
    }
  }

  private drawTile(pokemon: PlayerPokemon, left: number, y: number): void {
    const isFainted = pokemon.hp <= 0;
    const isFighting = pokemon.isOnField() && !isFainted;
    const tile = globalScene.add
      .rectangle(left, y, TILE.width, TILE.height, isFainted ? 0x402028 : isFighting ? 0x405890 : 0x282838, 0.8)
      .setOrigin(0)
      .setStrokeStyle(1, isFighting ? 0xf8d858 : 0x181828);

    const icon = addPokemonIcon(left + 10, y + TILE.height / 2 - 1, pokemon).setScale(0.5);
    if (isFainted) {
      icon.setTint(0x606070).setAlpha(0.7);
    }
    this.add([tile, icon]);

    const heldItem = getHeldItem(pokemon);
    if (heldItem && !isFainted) {
      this.add(globalScene.add.image(left + 16, y + TILE.height - 3.5, "items", getItemFrame(heldItem)).setScale(0.24));
    }

    const ratio = pokemon.getHpRatio(true);
    const { width, height } = HP_BAR;
    const x = left + HP_BAR.x;
    const bottom = y + HP_BAR.y + height;
    const color = ratio > 0.5 ? 0x48d068 : ratio > 0.25 ? 0xf8c030 : 0xf05040;
    this.add([
      globalScene.add.rectangle(x, bottom, width, height, 0x101018).setOrigin(0, 1),
      globalScene.add.rectangle(x, bottom, width, isFainted ? 0 : Math.max(height * ratio, 1), color).setOrigin(0, 1),
    ]);
    const statusColor = STATUS_COLORS[pokemon.status?.effect ?? StatusEffect.NONE];
    if (statusColor !== undefined && !isFainted) {
      this.add(globalScene.add.rectangle(left + 1.5, y + TILE.height - 4.5, 3, 3, statusColor).setOrigin(0));
    }
  }
}
