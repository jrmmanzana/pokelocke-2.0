/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getGenderColor, getGenderSymbol } from "#data/gender";
import { Button } from "#enums/buttons";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { createHpBar } from "#pokelocke/ui/hp-bar";
import { addPokemonIcon, getItemFrame } from "#pokelocke/ui/icons";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { SummaryScreen } from "#pokelocke/ui/summary-screen";
import { getHeldItem } from "#pokelocke/ui/team-column";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";

const LEAD = { x: 9, width: 110, height: 49 };
const BENCH = { x: 142, y: 8, width: 175, height: 24, spacing: 27 };
const MESSAGE = { x: 3, y: 148, height: 30 };
const CANCEL = { x: 262, y: 155, width: 52, height: 16 };
const MENU = { x: 238, width: 80, rowHeight: 14, padding: 7 };

export interface TeamScreenOptions {
  /** What the player is asked for. */
  title: string;
  team: readonly PlayerPokemon[];
  /** Who the cursor starts on. */
  index?: number;
  /** How many Pokemon are out, which get the big cards on the left. */
  leadCount?: number;
  /** Name of the menu option that picks a Pokemon. */
  action: string;
  /** Whether the player may leave without picking anyone. */
  canLeave?: boolean;
  /** @returns Why a Pokemon can't be picked, or `null` if it can */
  getObstacle?: (pokemon: PlayerPokemon, index: number) => string | null;
}

interface MenuOption {
  label: string;
  isDimmed?: boolean;
  /** @returns Whether it worked */
  run: () => boolean;
}

/**
 * The party menu of the handheld games: whoever is out on the left, everyone else down the right.
 * A menu with what to do opens on the chosen Pokemon.
 * Resolves with the place of the Pokemon in the team, or with `null` if the player left.
 */
export class TeamScreen extends PokelockeScreen<number | null> {
  private index: number;
  private isOnCancel = false;
  /** Place of the cursor in the menu, or `null` while the menu is closed. */
  private menuCursor: number | null = null;
  private summary: SummaryScreen | null = null;

  constructor(private readonly options: TeamScreenOptions) {
    super("team");
    this.index = options.index ?? 0;
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
  }

  private get canLeave(): boolean {
    return this.options.canLeave ?? true;
  }

  private get leadCount(): number {
    return this.options.leadCount ?? 1;
  }

  private getObstacle(): string | null {
    return this.options.getObstacle?.(this.options.team[this.index], this.index) ?? null;
  }

  private getMenu(): MenuOption[] {
    return [
      { label: this.options.action, isDimmed: this.getObstacle() !== null, run: () => this.confirm() },
      { label: "Summary", run: () => this.openSummary() },
      { label: "Cancel", run: () => this.closeMenu() },
    ];
  }

  // #region Drawing

  protected draw(): void {
    const { team, title } = this.options;
    team.forEach((pokemon, index) => this.drawSlot(pokemon, index));

    const isMenuOpen = this.menuCursor !== null;
    const { x, y, height } = MESSAGE;
    this.add(addWindow(x, y, isMenuOpen ? MENU.x - x - 1 : this.canLeave ? 238 : 314, height));
    const message = isMenuOpen ? (this.getObstacle() ?? `Do what with ${team[this.index].getNameToRender()}?`) : title;
    this.text(x + 9, y + height / 2, message, 80).setOrigin(0, 0.5);

    if (isMenuOpen) {
      this.drawMenu();
    } else if (this.canLeave) {
      this.image(
        CANCEL.x + CANCEL.width / 2,
        CANCEL.y + 8,
        "party_cancel",
        this.withCursor("party_cancel", this.isOnCancel),
      );
      this.image(CANCEL.x - 3, CANCEL.y + 8, "party_pb", this.withCursor("party_pb", this.isOnCancel));
      this.text(CANCEL.x + 30, CANCEL.y + 7.5, "CANCEL", 50, TextStyle.PARTY).setOrigin(0.5);
    }
  }

  private withCursor(frame: string, isSelected: boolean): string {
    return `${frame}${isSelected ? "_sel" : ""}`;
  }

  private getSlotArea(index: number) {
    const { leadCount } = this;
    if (index < leadCount) {
      return { x: LEAD.x, y: leadCount > 1 ? 12 + index * 66 : 40, width: LEAD.width, height: LEAD.height };
    }
    return {
      x: BENCH.x,
      y: BENCH.y + (index - leadCount) * BENCH.spacing,
      width: BENCH.width,
      height: BENCH.height,
    };
  }

  private drawSlot(pokemon: PlayerPokemon, index: number): void {
    const { x, y, width } = this.getSlotArea(index);
    const isLead = index < this.leadCount;
    const isFainted = pokemon.isFainted();
    const isSelected = index === this.index && !this.isOnCancel;
    const texture = isLead ? "party_slot_main" : "party_slot";
    const frame = this.withCursor(`${texture}${isFainted ? "_fnt" : ""}`, isSelected);
    this.image(x, y, texture, frame).setOrigin(0);

    // The ball and the icon stick out on the left.
    this.image(x + 5, y + 11, "party_pb", this.withCursor("party_pb", isSelected));
    const icon = this.add(addPokemonIcon(x + 11, y + (isLead ? 15 : 8), pokemon));
    if (isFainted) {
      icon.setTint(0xa0a0a8);
    }
    const heldItem = getHeldItem(pokemon);
    if (heldItem) {
      this.image(x + 24, y + (isLead ? 25 : 18), "items", getItemFrame(heldItem)).setScale(0.4);
    }

    const textX = x + 34;
    const nameY = y + (isLead ? 12 : 7);
    const levelY = nameY + 10.5;
    const label = (left: number, middle: number, content: string, size: number) =>
      this.text(left, middle, content, size, TextStyle.PARTY).setOrigin(0, 0.5);
    const name = label(textX, nameY, pokemon.getNameToRender(), 58);
    // Long nicknames have to fit in front of the HP bar.
    name.setScale(Math.min(name.scaleX, (name.scaleX * (isLead ? 72 : 60)) / name.displayWidth), name.scaleY);
    label(textX + 5, levelY, `Lv${pokemon.level}`, 52);
    const statusEffect = isFainted ? StatusEffect.FAINT : pokemon.status?.effect;
    if (statusEffect) {
      const statusFrame = StatusEffect[statusEffect].toLowerCase();
      this.image(textX + 44, levelY, getLocalizedSpriteKey("statuses"), statusFrame).setScale(0.9);
    } else {
      label(textX + 38, levelY, getGenderSymbol(pokemon.gender), 52)
        .setColor(getGenderColor(pokemon.gender))
        .setShadowColor(getGenderColor(pokemon.gender, true));
    }

    const barWidth = isLead ? 84 : 74;
    const barY = isLead ? y + 29 : y + 4;
    const right = x + width - 5;
    this.add(createHpBar(right - barWidth, barY, barWidth, pokemon.getHpRatio(true)));
    label(right, barY + (isLead ? 13 : 13.5), `${pokemon.hp}/${pokemon.getMaxHp()}`, 52).setOrigin(1, 0.5);
  }

  private getMenuTop(): number {
    return 178 - this.getMenu().length * MENU.rowHeight - MENU.padding * 2;
  }

  private drawMenu(): void {
    const { x, width, rowHeight, padding } = MENU;
    const top = this.getMenuTop();
    const menu = this.getMenu();
    this.add(addWindow(x, top, width, menu.length * rowHeight + padding * 2));
    menu.forEach(({ label, isDimmed }, row) => {
      const middle = top + padding + (row + 0.5) * rowHeight;
      this.text(x + 17, middle, label, 80)
        .setOrigin(0, 0.5)
        .setAlpha(isDimmed ? 0.45 : 1);
      if (row === this.menuCursor) {
        this.image(x + 11, middle, "cursor");
      }
    });
  }

  // #endregion
  // #region Input

  public override processInput(button: Button): boolean {
    return this.summary ? this.summary.processInput(button) : super.processInput(button);
  }

  protected press(button: Button): boolean {
    if (this.menuCursor !== null) {
      return this.pressInMenu(button, this.menuCursor);
    }
    const { leadCount } = this;
    const { length } = this.options.team;
    const stops = length + (this.canLeave ? 1 : 0);
    const cursor = this.isOnCancel ? length : this.index;
    switch (button) {
      case Button.ACTION:
        return this.isOnCancel ? this.leave() : this.openMenu(this.index);
      case Button.CANCEL:
        return this.leave();
      case Button.UP:
        return this.pointAt((cursor + stops - 1) % stops);
      case Button.DOWN:
        return this.pointAt((cursor + 1) % stops);
      case Button.LEFT:
        return cursor >= leadCount && this.pointAt(0);
      case Button.RIGHT:
        return cursor < leadCount && length > leadCount && this.pointAt(leadCount);
      default:
        return false;
    }
  }

  private pressInMenu(button: Button, cursor: number): boolean {
    const menu = this.getMenu();
    switch (button) {
      case Button.ACTION:
        return menu[cursor].run();
      case Button.CANCEL:
        return this.closeMenu();
      case Button.UP:
        return this.pointAtOption((cursor + menu.length - 1) % menu.length);
      case Button.DOWN:
        return this.pointAtOption((cursor + 1) % menu.length);
      default:
        return false;
    }
  }

  private pointAt(stop: number): boolean {
    return stop < this.options.team.length ? this.moveTo(stop) : this.pointAtCancel();
  }

  /** Put the cursor on a Pokemon. */
  public moveTo(index: number): boolean {
    this.isOnCancel = false;
    this.index = index;
    this.refresh();
    return true;
  }

  private pointAtCancel(): boolean {
    this.isOnCancel = true;
    this.refresh();
    return true;
  }

  private pointAtOption(cursor: number): boolean {
    this.menuCursor = cursor;
    this.refresh();
    return true;
  }

  private openMenu(index: number): boolean {
    this.menuCursor = 0;
    return this.moveTo(index);
  }

  private closeMenu(): boolean {
    this.menuCursor = null;
    this.refresh();
    return true;
  }

  private openSummary(): boolean {
    const summary = new SummaryScreen(this.options.team, this.index);
    this.summary = summary;
    summary.browse(() => {
      this.summary = null;
      summary.close();
      // Whoever was on show last is who the player is interested in.
      this.index = summary.index;
      this.closeMenu();
    });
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

  public override close(): void {
    this.summary?.close();
    this.summary = null;
    super.close();
  }

  public getHotspots(): Hotspot[] {
    if (this.summary) {
      return this.summary.getHotspots();
    }
    const isMenuOpen = this.menuCursor !== null;
    const slots = this.options.team.map((_, index): Hotspot => {
      const isCurrent = index === this.index && !this.isOnCancel;
      return {
        ...this.getSlotArea(index),
        // With the menu open, the mouse can cross the others on its way there. A click still picks another one.
        selected: isMenuOpen || isCurrent,
        select: () => this.moveTo(index),
        confirm: () => (isMenuOpen && isCurrent ? this.closeMenu() : this.openMenu(index)),
      };
    });
    if (isMenuOpen) {
      const options = this.getMenu().map(
        ({ run }, row): Hotspot => ({
          x: MENU.x,
          y: this.getMenuTop() + MENU.padding + row * MENU.rowHeight,
          width: MENU.width,
          height: MENU.rowHeight,
          selected: this.menuCursor === row,
          select: () => this.pointAtOption(row),
          confirm: run,
        }),
      );
      return [...slots, ...options];
    }
    if (this.canLeave) {
      const { x, y, width, height } = CANCEL;
      slots.push({
        x: x - 12,
        y: y - 4,
        width: width + 12,
        height: height + 8,
        selected: this.isOnCancel,
        select: () => this.pointAtCancel(),
        confirm: () => this.leave(),
      });
    }
    return slots;
  }

  // #endregion
}
