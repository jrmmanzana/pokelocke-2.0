/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getNatureName } from "#data/nature";
import { getTypeRgb } from "#data/type";
import { Button } from "#enums/buttons";
import { PokemonType } from "#enums/pokemon-type";
import { getShortenedStatKey, type PermanentStat, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { BattleButton, getButtonColor } from "#pokelocke/ui/battle-button";
import { addPokemonIcon, getItemFrame } from "#pokelocke/ui/icons";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { getHeldItem, STATUS_COLORS } from "#pokelocke/ui/team-column";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";
import i18next from "i18next";

const ROW = { x: 4, y: 22, width: 128, height: 24, spacing: 26 };
const DETAILS = { x: 136, y: 21, width: 181, height: 137 };
const BUTTONS = { y: 161, height: 16 };
const STATS: readonly PermanentStat[] = [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD];

const STATUS_LABELS: Partial<Record<StatusEffect, string>> = {
  [StatusEffect.POISON]: "Poisoned",
  [StatusEffect.TOXIC]: "Badly poisoned",
  [StatusEffect.PARALYSIS]: "Paralyzed",
  [StatusEffect.SLEEP]: "Asleep",
  [StatusEffect.FREEZE]: "Frozen",
  [StatusEffect.BURN]: "Burned",
};

export interface TeamScreenOptions {
  title: string;
  team: readonly PlayerPokemon[];
  /** Who the cursor starts on. */
  index?: number;
  /** Label of the button that picks a Pokemon. Without it, the screen only shows the team. */
  action?: string | undefined;
  /** Whether the player may leave without picking anyone. */
  canLeave?: boolean;
  /** @returns Why a Pokemon can't be picked, or `null` if it can */
  getObstacle?: (pokemon: PlayerPokemon, index: number) => string | null;
}

/**
 * The team on the left, and everything about the Pokemon under the cursor on the right.
 * Picking takes two presses: the first one settles on a Pokemon, the second one confirms.
 * Resolves with the place of the Pokemon in the team, or with `null` if the player left.
 */
export class TeamScreen extends PokelockeScreen<number | null> {
  private index: number;
  /** Whether the player settled on the Pokemon under the cursor, which puts the cursor on the buttons. */
  private isSettled = false;
  private isOnBack = false;

  constructor(private readonly options: TeamScreenOptions) {
    super("team");
    this.index = options.index ?? 0;
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
  }

  private get canLeave(): boolean {
    return this.options.canLeave ?? true;
  }

  private getObstacle(index = this.index): string | null {
    return this.options.getObstacle?.(this.options.team[index], index) ?? null;
  }

  protected draw(): void {
    const { title, team, action } = this.options;
    this.panel(0, 0, 320, 18, 0x242c50, 0x14182c);
    if (this.canLeave) {
      this.image(8, 9, "cursor_reverse");
    }
    this.text(16, 3, title, 66, TextStyle.SUMMARY_GOLD);
    team.forEach((pokemon, index) => this.drawRow(pokemon, index));
    this.drawDetails(team[this.index]);

    const { y, height } = BUTTONS;
    if (action) {
      const obstacle = this.getObstacle();
      const button = new BattleButton(DETAILS.x, y, 116, height, obstacle ?? action, obstacle ? 0x585c78 : 0x389858);
      this.add(button).setSelected(this.isSettled && !this.isOnBack);
    }
    if (this.canLeave) {
      const button = new BattleButton(256, y, 61, height, "Back", 0x4878c8);
      this.add(button).setSelected(this.isOnBack || !action);
    }
  }

  private drawRow(pokemon: PlayerPokemon, index: number): void {
    const { x, width, height } = ROW;
    const y = ROW.y + index * ROW.spacing;
    const isFainted = pokemon.isFainted();
    const isSelected = index === this.index;
    const frame = `party_slot${isFainted ? "_fnt" : ""}${isSelected ? "_sel" : ""}`;
    this.add(globalScene.add.nineslice(x, y, "party_slot", frame, width, height, 6, 6, 6, 6).setOrigin(0));

    const icon = this.add(addPokemonIcon(x + 16, y + 9, pokemon)).setScale(0.8);
    if (isFainted) {
      icon.setTint(0x808090).setAlpha(0.7);
    }
    const name = this.text(x + 33, y + 2, pokemon.getNameToRender(), 60, TextStyle.MESSAGE);
    // Long nicknames make room for the level.
    name.setScale(Math.min(name.scaleX, (name.scaleX * 62) / name.displayWidth), name.scaleY);
    this.text(x + width - 5, y + 2, `Lv.${pokemon.level}`, 54, TextStyle.MESSAGE).setOrigin(1, 0);

    const ratio = pokemon.getHpRatio(true);
    const color = ratio > 0.5 ? 0x48d068 : ratio > 0.25 ? 0xf8c030 : 0xf05040;
    this.panel(x + 34, y + 15, 48, 4, 0x141828, 0x6e7cac);
    if (!isFainted) {
      this.add(globalScene.add.rectangle(x + 34.5, y + 15.5, Math.max(47 * ratio, 1), 3, color).setOrigin(0));
    }
    const isOut = pokemon.isOnField() && !isFainted;
    const health = isFainted ? "Fainted" : `${pokemon.hp}/${pokemon.getMaxHp()}`;
    this.text(x + width - 5, y + 12, health, 48, TextStyle.MESSAGE).setOrigin(1, 0);
    const statusColor = STATUS_COLORS[pokemon.status?.effect ?? StatusEffect.NONE];
    if (statusColor !== undefined && !isFainted) {
      this.panel(x + 27, y + 15, 4, 4, statusColor, 0x141828);
    }
    if (isOut) {
      // Marks who is in battle
      this.add(globalScene.add.rectangle(x + 2, y + 5, 2, height - 10, 0xf8d068).setOrigin(0));
    }
  }

  private drawDetails(pokemon: PlayerPokemon): void {
    const left = DETAILS.x + 7;
    const right = DETAILS.x + DETAILS.width - 7;
    this.add(addWindow(DETAILS.x, DETAILS.y, DETAILS.width, DETAILS.height));

    const name = this.text(left, 25, pokemon.getNameToRender(), 72, TextStyle.SUMMARY_GOLD);
    this.text(left + name.displayWidth + 4, 26, `Lv.${pokemon.level}`, 60);
    pokemon.getTypes(true).forEach((type, index) => {
      const key = getLocalizedSpriteKey("types");
      this.image(right - 12 - index * 26, 32, key, PokemonType[type].toLowerCase()).setScale(0.75);
    });

    const status = pokemon.isFainted() ? "Fainted" : STATUS_LABELS[pokemon.status?.effect ?? StatusEffect.NONE];
    const nature = getNatureName(pokemon.getNature(), true, true, true);
    this.text(left, 38, `HP ${pokemon.hp}/${pokemon.getMaxHp()}${status ? `   ${status}` : ""}`, 54);
    this.text(right, 38, nature, 54).setOrigin(1, 0);

    // Stats side by side
    const width = (right - left) / STATS.length;
    STATS.forEach((stat, index) => {
      const x = left + index * width;
      this.panel(x, 50, width - 2, 17, 0x1c2240, 0x3e4a7c);
      const label = i18next.t(getShortenedStatKey(stat));
      this.text(x + width / 2 - 1, 54.5, label, 42)
        .setOrigin(0.5)
        .setColor("#a8b8e8");
      this.text(x + width / 2 - 1, 62, `${pokemon.getStat(stat, false)}`, 54).setOrigin(0.5);
    });

    const ability = pokemon.getAbility();
    this.text(left, 69, ability.name, 57, TextStyle.SUMMARY_GREEN);
    this.text(left, 77, ability.description, 45).setWordWrapWidth((right - left) * 6);

    const heldItem = getHeldItem(pokemon);
    if (heldItem) {
      this.image(left + 5, 107, "items", getItemFrame(heldItem)).setScale(0.4);
    }
    const itemLabel = heldItem ? getPokelockeItemLabel(heldItem) : "No held item";
    this.text(left + (heldItem ? 13 : 0), 102, itemLabel, 54);

    pokemon.moveset.slice(0, 4).forEach((move, index) => {
      const color = getButtonColor(getTypeRgb(pokemon.getMoveType(move.getMove())));
      const buttonWidth = (right - left) / 2 - 1;
      const x = left + (index % 2) * (buttonWidth + 2);
      const button = new BattleButton(x, 113 + Math.floor(index / 2) * 20, buttonWidth, 18, move.getName(), color);
      this.add(button)
        .alignLeft()
        .addDetail(`${move.getMovePp() - move.ppUsed}/${move.getMovePp()}`);
    });
  }

  protected press(button: Button): boolean {
    const { team, action } = this.options;
    switch (button) {
      case Button.ACTION:
        if (!action || this.isOnBack) {
          return this.leave();
        }
        return this.isSettled ? this.confirm() : this.settle(this.index);
      case Button.CANCEL:
        if (this.isSettled) {
          this.isSettled = false;
          this.isOnBack = false;
          this.refresh();
          return true;
        }
        return this.leave();
      case Button.UP:
      case Button.DOWN: {
        const step = button === Button.UP ? team.length - 1 : 1;
        this.isSettled = false;
        return this.moveTo((this.index + step) % team.length);
      }
      case Button.LEFT:
        if (this.isOnBack && action) {
          this.isOnBack = false;
        } else if (this.isSettled) {
          this.isSettled = false;
        } else {
          return false;
        }
        this.refresh();
        return true;
      case Button.RIGHT:
        if (!action || this.isOnBack) {
          return false;
        }
        if (!this.isSettled) {
          return this.settle(this.index);
        }
        return this.canLeave && this.pointAtBack();
      default:
        return false;
    }
  }

  /** Put the cursor on a Pokemon. */
  public moveTo(index: number): boolean {
    this.isOnBack = false;
    this.index = index;
    this.refresh();
    return true;
  }

  private settle(index: number): boolean {
    this.isSettled = true;
    return this.moveTo(index);
  }

  private pointAtBack(): boolean {
    this.isOnBack = true;
    this.refresh();
    return true;
  }

  private confirm(): boolean {
    if (this.getObstacle() !== null) {
      return false;
    }
    this.finish(this.index);
    return true;
  }

  private leave(): boolean {
    if (!this.canLeave) {
      return false;
    }
    this.finish(null);
    return true;
  }

  public getHotspots(): Hotspot[] {
    const { team, action } = this.options;
    const rows = team.map((_, index): Hotspot => {
      const area = { x: ROW.x, y: ROW.y + index * ROW.spacing, width: ROW.width, height: ROW.height };
      const isCurrent = index === this.index;
      if (!action) {
        return { ...area, selected: isCurrent, select: () => this.moveTo(index), confirm: () => {} };
      }
      // Once settled, the mouse can cross other rows on its way to the button. A click still picks another one.
      return {
        ...area,
        selected: (isCurrent && !this.isOnBack) || this.isSettled,
        select: () => this.moveTo(index),
        confirm: () => (this.isSettled && isCurrent ? this.confirm() : this.settle(index)),
      };
    });
    const { y, height } = BUTTONS;
    if (action) {
      rows.push({
        x: DETAILS.x,
        y,
        width: 116,
        height,
        selected: this.isSettled && !this.isOnBack,
        select: () => this.settle(this.index),
        confirm: () => this.confirm(),
      });
    }
    if (this.canLeave) {
      const back = { selected: this.isOnBack, select: () => this.pointAtBack(), confirm: () => this.leave() };
      rows.push({ x: 256, y, width: 61, height, ...back }, { x: 0, y: 0, width: 130, height: 18, ...back });
    }
    return rows;
  }
}
