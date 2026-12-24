/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import type { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { addSpeciesIcon, type IconLook } from "#pokelocke/ui/icons";
import { createPlate } from "#pokelocke/ui/party-card";
import { DARK, PokelockeScreen } from "#pokelocke/ui/screen";
import type { Hotspot } from "#ui/utils/hotspots";

export interface ListEntry<V> {
  label: string;
  value: V;
  description: string;
  /** Short text on the right, such as a price or a quantity. */
  detail?: string;
  /** Frame in the `items` atlas. */
  icon?: string;
  /** Shown instead of an item icon. */
  species?: { id: SpeciesId; look?: IconLook };
  /** Greyed out, but still selectable so that its description can be read. */
  dimmed?: boolean;
  /** Set for an entry that others belong to: whether they are listed below it. */
  isExpanded?: boolean;
  /** Belongs to the entry above, so it is indented and has no icon in the list. */
  isNested?: boolean;
}

export interface ListTab<V> {
  name: string;
  /** Frame in the `items` atlas. */
  icon: string;
  entries: () => ListEntry<V>[];
  /** Shown instead of a list without entries. */
  empty: string;
  /** Marked with a dot, for something out of the ordinary. */
  isNew?: boolean;
  /** Drawn as a button with its name in the title bar, instead of as an icon. At most one tab can be. */
  isButton?: boolean;
}

export interface ListScreenConfig<V> {
  name: string;
  title: string;
  tabs: readonly ListTab<V>[];
  /** Text in the top-right corner. */
  status?: () => string;
  /** Sets the place apart from others: the title bar, the open tab and the chosen entry. */
  color: number;
  /** Large image on the left while the selected entry has no icon. */
  art?: string;
  /** The Pokemon that all of this is about, shown while the selected entry has no icon. */
  portrait?: { id: SpeciesId; look?: IconLook };
}

const ROWS = 7;
const ROW_HEIGHT = 15;
const LIST = { x: 126, y: 25, width: 188 };
const TAB_WIDTH = 23;
const TAB_BUTTON = { x: 126, y: 2.5, width: 44, height: 14 };

/** Tabs on the left, a list on the right and a description below, like the bag of the fifth generation. */
export class ListScreen<V> extends PokelockeScreen<V | null> {
  private tab = 0;
  private cursor = 0;
  private scroll = 0;
  private entries: ListEntry<V>[] = [];

  constructor(private readonly config: ListScreenConfig<V>) {
    super(config.name);
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
  }

  /** The place of the open tab. */
  public get openedTab(): number {
    return this.tab;
  }

  /** Stop waiting for the player, because there is nothing to pick any more. */
  public dismiss(): void {
    if (this.isWaiting) {
      this.finish(null);
    }
  }

  public openTab(index: number, cursor = 0): this {
    this.tab = index;
    this.cursor = cursor;
    this.scroll = 0;
    return this;
  }

  protected draw(): void {
    const { config } = this;
    this.entries = config.tabs[this.tab].entries();
    this.cursor = Phaser.Math.Clamp(this.cursor, 0, Math.max(this.entries.length - 1, 0));
    this.scroll = Phaser.Math.Clamp(this.scroll, Math.max(this.cursor - ROWS + 1, 0), this.cursor);

    this.panel(0, 0, 320, 19, config.color, DARK.outline);
    this.image(9, 10, "cursor_reverse");
    this.text(17, 4, config.title, 72, TextStyle.SUMMARY_GOLD);
    if (config.status) {
      this.text(312, 5, config.status(), 60, TextStyle.MONEY).setOrigin(1, 0);
    }
    this.drawTabs();
    this.drawSpotlight();
    this.drawRows();

    this.add(createPlate({ x: 2, y: 137, width: 316, height: 41 }));
    const entry = this.entries.at(this.cursor);
    this.lightText(10, 143, entry?.description ?? config.tabs[this.tab].empty).setWordWrapWidth(1790);
  }

  private drawTabs(): void {
    const { tabs, color } = this.config;
    tabs.forEach((tab, index) => {
      const isOpen = index === this.tab;
      if (tab.isButton) {
        this.button(TAB_BUTTON.x, TAB_BUTTON.y, TAB_BUTTON.width, tab.name, isOpen);
        return;
      }
      const { x, y } = this.getTabPosition(index);
      this.panel(x, y, TAB_WIDTH - 2, 19, isOpen ? color : DARK.well, isOpen ? 0xf8d858 : DARK.wellLine);
      this.image(x + (TAB_WIDTH - 2) / 2, y + 9.5, "items", tab.icon)
        .setScale(0.5)
        .setAlpha(isOpen ? 1 : 0.55);
      if (tab.isNew) {
        this.add(globalScene.add.circle(x + TAB_WIDTH - 4, y + 2, 3, 0xf83838).setStrokeStyle(1, 0xffffff));
      }
    });
    this.text(62, 50, tabs[this.tab].name, 66, TextStyle.MESSAGE).setOrigin(0.5, 0);
  }

  private getTabPosition(index: number): { x: number; y: number } {
    const count = this.config.tabs.filter(({ isButton }) => !isButton).length;
    return { x: 62 - (count * TAB_WIDTH) / 2 + index * TAB_WIDTH, y: 26 };
  }

  private drawSpotlight(): void {
    const entry = this.entries.at(this.cursor);
    this.add(globalScene.add.circle(62, 97, 33, DARK.title).setStrokeStyle(2, 0xe8e8f0));
    if (entry?.species) {
      this.add(addSpeciesIcon(62, 95, entry.species.id, entry.species.look).setScale(1.5));
    } else if (entry?.icon) {
      this.image(62, 97, "items", entry.icon).setScale(1.5);
    } else if (this.config.portrait) {
      const { id, look } = this.config.portrait;
      this.add(addSpeciesIcon(62, 95, id, look).setScale(1.5));
    } else if (this.config.art) {
      this.image(62, 97, this.config.art);
    }
  }

  private drawRows(): void {
    this.panel(LIST.x, LIST.y, LIST.width, ROWS * ROW_HEIGHT + 4, DARK.well, 0xe8e8f0);
    if (this.entries.length === 0) {
      this.text(LIST.x + LIST.width / 2, 78, "Nothing here", 60, TextStyle.MESSAGE).setOrigin(0.5);
      return;
    }
    this.entries.slice(this.scroll, this.scroll + ROWS).forEach((entry, row) => {
      const y = LIST.y + 2 + row * ROW_HEIGHT;
      if (this.scroll + row === this.cursor) {
        this.panel(LIST.x + 2, y, LIST.width - 4, ROW_HEIGHT - 1, this.config.color, 0xf8d858);
      } else if (row % 2) {
        this.add(globalScene.add.rectangle(LIST.x + 2, y, LIST.width - 4, ROW_HEIGHT - 1, DARK.row).setOrigin(0));
      }
      const isSelected = this.scroll + row === this.cursor;
      const alpha = entry.dimmed ? (isSelected ? 0.8 : 0.5) : 1;
      if (entry.isNested) {
        this.add(globalScene.add.rectangle(LIST.x + 27, y + 7, 2, 2, isSelected ? 0xf8f8f8 : 0x9094b8)).setAlpha(alpha);
      } else if (entry.species) {
        this.add(addSpeciesIcon(LIST.x + 13, y + 6, entry.species.id, entry.species.look).setScale(0.5)).setAlpha(
          alpha,
        );
      } else if (entry.icon) {
        this.image(LIST.x + 13, y + 7, "items", entry.icon)
          .setScale(0.42)
          .setAlpha(alpha);
      }
      this.lightText(LIST.x + (entry.isNested ? 32 : 25), y + 2, entry.label).setAlpha(alpha);
      const hasArrow = entry.isExpanded !== undefined;
      if (hasArrow) {
        const arrow = globalScene.add.triangle(LIST.x + LIST.width - 11, y + 7, 0, 0, 0, 6, 4, 3, 0xf8f8f8);
        this.add(arrow.setAngle(entry.isExpanded ? 90 : 0)).setAlpha(alpha);
      }
      if (entry.detail) {
        this.lightText(LIST.x + LIST.width - (hasArrow ? 17 : 8), y + 2, entry.detail)
          .setOrigin(1, 0)
          .setAlpha(alpha);
      }
    });
    if (this.entries.length > ROWS) {
      const track = ROWS * ROW_HEIGHT;
      const thumb = Math.max((track * ROWS) / this.entries.length, 6);
      const top = ((track - thumb) * this.scroll) / (this.entries.length - ROWS);
      this.add(globalScene.add.rectangle(LIST.x + LIST.width + 1, LIST.y + 2 + top, 3, thumb, 0xf8d858).setOrigin(0));
    }
  }

  protected press(button: Button): boolean {
    const { tabs } = this.config;
    const count = this.entries.length;
    switch (button) {
      case Button.ACTION:
        if (count === 0) {
          return false;
        }
        this.finish(this.entries[this.cursor].value);
        return true;
      case Button.CANCEL:
        this.finish(null);
        return true;
      case Button.UP:
        return count > 1 && this.moveTo((this.cursor + count - 1) % count);
      case Button.DOWN:
        return count > 1 && this.moveTo((this.cursor + 1) % count);
      case Button.LEFT:
      case Button.RIGHT: {
        if (tabs.length === 1) {
          return false;
        }
        const step = button === Button.LEFT ? tabs.length - 1 : 1;
        this.openTab((this.tab + step) % tabs.length).refresh();
        return true;
      }
      default:
        return false;
    }
  }

  public override get isScrollable(): boolean {
    return true;
  }

  public override scrollBy(rows: number): void {
    const scroll = Phaser.Math.Clamp(this.scroll + rows, 0, Math.max(this.entries.length - ROWS, 0));
    if (scroll !== this.scroll) {
      this.scroll = scroll;
      // The cursor stays in view.
      this.moveTo(Phaser.Math.Clamp(this.cursor, scroll, scroll + ROWS - 1));
    }
  }

  private moveTo(cursor: number): boolean {
    this.cursor = cursor;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const rows = this.entries.slice(this.scroll, this.scroll + ROWS).map((_, row) => ({
      x: LIST.x,
      y: LIST.y + 2 + row * ROW_HEIGHT,
      width: LIST.width,
      height: ROW_HEIGHT,
      selected: this.scroll + row === this.cursor,
      select: () => this.moveTo(this.scroll + row),
    }));
    const tabs = this.config.tabs.map(({ isButton }, index) => ({
      ...(isButton ? TAB_BUTTON : { ...this.getTabPosition(index), width: TAB_WIDTH, height: 19 }),
      selected: false,
      select: () => this.openTab(index).refresh(),
      direct: true,
    }));
    return [...rows, ...tabs, this.getBackHotspot()];
  }

  /** The title bar doubles as a way out for mouse players. */
  private getBackHotspot(): Hotspot {
    return { x: 0, y: 0, width: 120, height: 19, selected: true, select: () => {}, confirm: () => this.finish(null) };
  }
}
