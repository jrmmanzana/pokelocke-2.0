/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import type { PlayerPokemon } from "#field/pokemon";
import { OPTION_MENU_LEFT, OptionMenu } from "#pokelocke/ui/option-menu";
import { type Area, createDarkButton, createPartyCard, shrinkToFit } from "#pokelocke/ui/party-card";
import { renamePokemon } from "#pokelocke/ui/rename";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { SummaryScreen } from "#pokelocke/ui/summary-screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";

const COLUMNS = 2;
/** The second column sits a little lower. */
const CARD = { x: 6, y: 5, width: 152, height: 41, spacingX: 156, spacingY: 45, stagger: 5 };
const MESSAGE = { x: 3, y: 148, height: 30 };
const CANCEL = { x: 246, y: 153, width: 70, height: 20 };

export interface TeamScreenOptions {
  /** What the player is asked for. */
  title: string;
  team: readonly PlayerPokemon[];
  /** Who the cursor starts on. */
  index?: number;
  /** How many Pokemon are in battle at the moment. */
  leadCount?: number;
  /** Name of the menu option that picks a Pokemon. */
  action: string;
  /** Whether the player may leave without picking anyone. */
  canLeave?: boolean;
  /** @returns Why a Pokemon can't be picked, or `null` if it can */
  getObstacle?: (pokemon: PlayerPokemon, index: number) => string | null;
  /** Whether whoever can't be picked is dimmed from the start. */
  dimsObstacles?: boolean;
  /** A word or two for the foot of a card. */
  getTag?: ((pokemon: PlayerPokemon) => string) | undefined;
}

/**
 * The party menu, after the handheld games of the fifth generation: two columns of cards.
 * A menu with what to do opens on the chosen Pokemon.
 * Resolves with the place of the Pokemon in the team, or with `null` if the player left.
 */
export class TeamScreen extends PokelockeScreen<number | null> {
  private index: number;
  private isOnCancel = false;
  /** What can be done with the chosen Pokemon, while that is being asked. */
  private menu: OptionMenu | null = null;
  private summary: SummaryScreen | null = null;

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

  // #region Drawing

  protected draw(): void {
    const { team, title, leadCount = 0, dimsObstacles, getTag } = this.options;
    team.forEach((pokemon, index) => {
      const isSelected = index === this.index && !this.isOnCancel;
      const tag = index < leadCount ? "In battle" : getTag?.(pokemon);
      const card = createPartyCard(this.getCardArea(index), pokemon, { isSelected, tag });
      this.add(card).setAlpha(dimsObstacles && this.getObstacle(index) !== null ? 0.45 : 1);
    });

    const { x, y, height } = MESSAGE;
    const right = this.menu ? OPTION_MENU_LEFT - 2 : this.canLeave ? CANCEL.x - 3 : 317;
    this.add(addWindow(x, y, right - x, height));
    const message = this.menu ? (this.getObstacle() ?? `Do what with ${team[this.index].getNameToRender()}?`) : title;
    shrinkToFit(this.text(x + 9, y + height / 2, message, 78).setOrigin(0, 0.5), right - x - 16);

    if (this.menu) {
      this.add(this.menu.create());
    } else if (this.canLeave) {
      this.add(createDarkButton(CANCEL, "Cancel", this.isOnCancel, true));
    }
  }

  private getCardArea(index: number): Area {
    const { x, y, width, height, spacingX, spacingY, stagger } = CARD;
    const column = index % COLUMNS;
    return {
      x: x + column * spacingX,
      y: y + Math.floor(index / COLUMNS) * spacingY + column * stagger,
      width,
      height,
    };
  }

  // #endregion
  // #region Input

  public override processInput(button: Button): boolean {
    return this.summary ? this.summary.processInput(button) : super.processInput(button);
  }

  protected press(button: Button): boolean {
    if (this.menu) {
      return this.menu.press(button);
    }
    const { index, isOnCancel } = this;
    const last = this.options.team.length - 1;
    switch (button) {
      case Button.ACTION:
        return isOnCancel ? this.leave() : this.openMenu(index);
      case Button.CANCEL:
        return this.leave();
      case Button.UP:
        if (isOnCancel) {
          return this.moveTo(last);
        }
        return index >= COLUMNS && this.moveTo(index - COLUMNS);
      case Button.DOWN: {
        if (isOnCancel) {
          return false;
        }
        const isInLastRow = Math.floor(index / COLUMNS) === Math.floor(last / COLUMNS);
        return isInLastRow ? this.canLeave && this.pointAtCancel() : this.moveTo(Math.min(index + COLUMNS, last));
      }
      case Button.LEFT:
        return !isOnCancel && index % COLUMNS > 0 && this.moveTo(index - 1);
      case Button.RIGHT:
        return !isOnCancel && index % COLUMNS < COLUMNS - 1 && index < last && this.moveTo(index + 1);
      default:
        return false;
    }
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

  private openMenu(index: number): boolean {
    this.index = index;
    this.isOnCancel = false;
    this.menu = new OptionMenu(
      [
        { label: this.options.action, isDimmed: this.getObstacle() !== null, run: () => this.confirm() },
        { label: "Summary", run: () => this.openSummary() },
        { label: "Rename", run: () => this.rename() },
        { label: "Cancel", run: () => this.closeMenu() },
      ],
      () => this.refresh(),
    );
    this.refresh();
    return true;
  }

  private closeMenu(): boolean {
    this.menu = null;
    this.refresh();
    return true;
  }

  private rename(): boolean {
    void renamePokemon(this.options.team[this.index]).then(() => {
      if (this.isWaiting) {
        this.closeMenu();
      }
    });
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
    const { menu } = this;
    const cards = this.options.team.map((_, index): Hotspot => {
      const isCurrent = index === this.index && !this.isOnCancel;
      return {
        ...this.getCardArea(index),
        // With the menu open, the mouse can cross the others on its way there. A click still picks another one.
        selected: menu !== null || isCurrent,
        select: () => this.moveTo(index),
        confirm: () => (menu && isCurrent ? this.closeMenu() : this.openMenu(index)),
      };
    });
    if (menu) {
      return [...cards, ...menu.getHotspots()];
    }
    if (this.canLeave) {
      cards.push({
        ...CANCEL,
        selected: this.isOnCancel,
        select: () => this.pointAtCancel(),
        confirm: () => this.leave(),
      });
    }
    return cards;
  }

  // #endregion
}
