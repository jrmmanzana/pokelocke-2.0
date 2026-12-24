/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves, allSpecies } from "#data/data-lists";
import { Button } from "#enums/buttons";
import { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { getStarterOptions, type PokelockeStarterOption, type StarterSource } from "#pokelocke/rules/legacy-starters";
import { getFirstStage, hasHiddenAbility, isLegendaryStarter } from "#pokelocke/rules/unlocks";
import type { PokelockeSystemData } from "#pokelocke/run/run-state";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { choose, getTypeName, type MenuOption } from "#pokelocke/ui/menu";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { getVariantTint } from "#sprites/variant";
import { FilterTextRow } from "#ui/filter-text";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";

export interface PickedStarter {
  speciesId: SpeciesId;
  abilityIndex: number;
  isShiny: boolean;
}

const HIDDEN_ABILITY_INDEX = 2;
const COLUMNS = 11;
const ROWS = 7;
const CELL = 19;
const GRID = { x: 109, y: 20 };
const STARTING_LEVEL = 5;
const STAR_TINT = getVariantTint(0);
const STAT_LABELS = ["HP", "Atk", "Def", "SpA", "SpD", "Spe"];

const SOURCE_COLORS: Readonly<Record<StarterSource, number>> = {
  base: 0x6898c8,
  caught: 0x58a868,
  earned: 0xe89838,
  locked: 0x4c7898,
};
const SOURCE_NAMES: Readonly<Record<StarterSource, string>> = {
  base: "Regular starter",
  caught: "Caught",
  earned: "Unlocked",
  locked: "Locked",
};

export type StarterVisibility = "available" | "all" | "locked" | "legendary";
type FilterId = "generation" | "type" | "show" | "sort" | "name";

export interface StarterFilters {
  generation: number | null;
  type: PokemonType | null;
  show: StarterVisibility;
  sort: "number" | "name" | "stats";
  name: string;
}

const SHOW_NAMES: Readonly<Record<StarterVisibility, string>> = {
  available: "Available",
  all: "All",
  locked: "Locked",
  legendary: "Legendary",
};
const SORT_NAMES: Readonly<Record<StarterFilters["sort"], string>> = {
  number: "Number",
  name: "Name",
  stats: "Stats",
};
const FILTERS: readonly FilterId[] = ["generation", "type", "show", "sort", "name"];
const FILTER_WIDTH = 42;

function isFromLastRun({ source, isCarriedOver }: PokelockeStarterOption): boolean {
  return source !== "locked" && isCarriedOver;
}

export function filterStarters(
  options: readonly PokelockeStarterOption[],
  { generation, type, show, sort, name }: StarterFilters,
): PokelockeStarterOption[] {
  const query = name.trim().toLowerCase();
  const matches = options.filter(({ speciesId, source }) => {
    const species = getPokemonSpecies(speciesId);
    const isShown =
      show === "all"
      || (show === "legendary" ? isLegendaryStarter(speciesId) : (source === "locked") === (show === "locked"));
    return (
      isShown
      && (generation === null || species.generation === generation)
      && (type === null || species.isOfType(type))
      && species.name.toLowerCase().includes(query)
    );
  });
  if (sort === "name") {
    matches.sort((a, b) => getPokemonSpecies(a.speciesId).name.localeCompare(getPokemonSpecies(b.speciesId).name));
  } else if (sort === "stats") {
    matches.sort((a, b) => getPokemonSpecies(b.speciesId).baseTotal - getPokemonSpecies(a.speciesId).baseTotal);
  }
  // Perfect IVs only last for one run, so they should be hard to miss.
  return [...matches.filter(o => isFromLastRun(o)), ...matches.filter(o => !isFromLastRun(o))];
}

type StarterChoice =
  | { kind: "pick"; option: PokelockeStarterOption }
  | { kind: "filter"; id: FilterId }
  | { kind: "back" };

/** The starter list: a Pokedex of everything that can begin a run, locked or not. */
export class StarterScreen extends PokelockeScreen<StarterChoice> {
  private readonly options: PokelockeStarterOption[];
  private shown: PokelockeStarterOption[] = [];
  private filters: StarterFilters = { generation: null, type: null, show: "available", sort: "number", name: "" };
  private cursor = 0;
  /** Index of the first visible row. */
  private scroll = 0;
  /** The selected filter, while the cursor is on the filter bar. */
  private filterCursor: number | null = null;
  private sprite: Phaser.GameObjects.Sprite | null = null;
  private previewed: SpeciesId | null = null;

  constructor(private readonly system: PokelockeSystemData) {
    super("starters");
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
    // The stage for the sprite, above the name, ability, stats and moves
    this.root.add(addWindow(2, 2, 104, 162));
    this.root.add(globalScene.add.rectangle(6, 6, 96, 83, 0x86b0e8).setOrigin(0));
    this.root.add(globalScene.add.ellipse(54, 85, 70, 11, 0x5c88c8));
    this.options = getStarterOptions(system);
    this.shown = filterStarters(this.options, this.filters);
  }

  /** Let the player browse until they settle on a starter. */
  public async pick(): Promise<PickedStarter | null> {
    while (true) {
      const choice = await this.ask();
      if (choice.kind === "back") {
        return null;
      }
      if (choice.kind === "filter") {
        await this.changeFilter(choice.id);
        continue;
      }
      const { speciesId, hasWon } = choice.option;
      const abilityIndex = await this.chooseAbility(speciesId);
      const isShiny = abilityIndex === null ? null : hasWon ? await this.chooseColors(speciesId) : false;
      if (abilityIndex !== null && isShiny !== null) {
        return { speciesId, abilityIndex, isShiny };
      }
    }
  }

  /** @returns The chosen ability's index, or `null` to go back */
  private async chooseAbility(speciesId: SpeciesId): Promise<number | null> {
    if (!this.system.hiddenAbilityUnlocks?.includes(speciesId)) {
      return 0;
    }
    const species = getPokemonSpecies(speciesId);
    return choose<number | null>(`Which ability should ${species.name} have?`, [
      { label: allAbilities[species.getAbility(0)].name, value: 0 },
      { label: `${allAbilities[species.abilityHidden].name} (hidden)`, value: HIDDEN_ABILITY_INDEX },
      { label: "Back", value: null },
    ]);
  }

  /** @returns Whether it should be shiny, or `null` to go back */
  private chooseColors(speciesId: SpeciesId): Promise<boolean | null> {
    return choose<boolean | null>(
      `You have won with ${getPokemonSpecies(speciesId).name}! Which colors should it have?`,
      [
        { label: "Shiny", value: true },
        { label: "Regular", value: false },
        { label: "Back", value: null },
      ],
    );
  }

  public override close(): void {
    this.previewed = null;
    super.close();
  }

  // #region Filters

  private async changeFilter(id: FilterId): Promise<void> {
    const { filters } = this;
    switch (id) {
      case "generation":
        filters.generation = await this.chooseFilter("Which generation?", filters.generation, [
          { label: "Any", value: null },
          ...Array.from({ length: 9 }, (_, index) => ({ label: `Gen ${index + 1}`, value: index + 1 })),
        ]);
        break;
      case "type":
        filters.type = await this.chooseFilter("Which type?", filters.type, [
          { label: "Any", value: null },
          ...Array.from({ length: PokemonType.FAIRY + 1 }, (_, type) => ({
            label: getTypeName(type as PokemonType),
            value: type as PokemonType,
          })),
        ]);
        break;
      case "show":
        filters.show = await this.chooseFilter("Show which Pokemon?", filters.show, toOptions(SHOW_NAMES));
        break;
      case "sort":
        filters.sort = await this.chooseFilter("Sort by what?", filters.sort, toOptions(SORT_NAMES));
        break;
      case "name":
        filters.name = filters.name ? "" : await askForName();
        break;
    }
    this.shown = filterStarters(this.options, filters);
    this.cursor = 0;
    this.scroll = 0;
    if (this.shown.length > 0) {
      this.filterCursor = null;
    }
  }

  private chooseFilter<V>(prompt: string, current: V, options: MenuOption<V>[]): Promise<V> {
    return choose(prompt, [...options, { label: "Back", value: current }]);
  }

  private getFilterLabel(id: FilterId): string {
    const { generation, type, show, sort, name } = this.filters;
    switch (id) {
      case "generation":
        return generation === null ? "Gen" : `Gen ${generation}`;
      case "type":
        return type === null ? "Type" : getTypeName(type);
      case "show":
        return SHOW_NAMES[show];
      case "sort":
        return SORT_NAMES[sort];
      case "name":
        return name ? `"${name.slice(0, 7)}"` : "Search";
    }
  }

  // #endregion
  // #region Drawing

  protected draw(): void {
    const firstRow = Math.floor(this.cursor / COLUMNS);
    this.scroll = Phaser.Math.Clamp(this.scroll, Math.max(firstRow - ROWS + 1, 0), firstRow);

    FILTERS.forEach((id, index) => {
      this.button(
        GRID.x + index * FILTER_WIDTH,
        2,
        FILTER_WIDTH - 2,
        this.getFilterLabel(id),
        index === this.filterCursor,
      );
    });
    this.drawGrid();
    this.drawPreview();
  }

  private drawGrid(): void {
    this.panel(GRID.x - 1, GRID.y - 1, COLUMNS * CELL + 1, ROWS * CELL + 1, 0x205c80, 0x203048);
    const first = this.scroll * COLUMNS;
    this.shown.slice(first, first + COLUMNS * ROWS).forEach((option, index) => {
      const { speciesId, source } = option;
      const x = GRID.x + (index % COLUMNS) * CELL;
      const y = GRID.y + Math.floor(index / COLUMNS) * CELL;
      const isSelected = this.filterCursor === null && first + index === this.cursor;
      const cell = this.panel(x, y, CELL - 1, CELL - 1, SOURCE_COLORS[source], isSelected ? 0xf83838 : 0x205c80);
      if (isSelected) {
        cell.setFillStyle(0xf8f8f8).setStrokeStyle(1.5, 0xf83838);
      }
      const icon = this.add(addSpeciesIcon(x + 9, y + 8, speciesId).setScale(0.55));
      if (source === "locked") {
        icon.setTint(0x506070).setAlpha(isSelected ? 1 : 0.8);
      }
      if (option.hasWon) {
        this.image(x + 14, y + 4, "shiny_star_small")
          .setScale(0.8)
          .setTint(STAR_TINT);
      }
      if (isFromLastRun(option)) {
        this.add(globalScene.add.rectangle(x + 12.5, y + 12.5, 5, 5, 0x203048).setOrigin(0));
        this.text(x + 13, y + 11.5, "IV", 30, TextStyle.SUMMARY_GOLD);
      }
    });
    if (this.shown.length === 0) {
      this.text(GRID.x + 104, 80, "No Pokemon match these filters", 60, TextStyle.MESSAGE).setOrigin(0.5);
    }
    const rows = Math.ceil(this.shown.length / COLUMNS);
    if (rows > ROWS) {
      const track = ROWS * CELL;
      const thumb = Math.max((track * ROWS) / rows, 6);
      const top = ((track - thumb) * this.scroll) / (rows - ROWS);
      this.add(globalScene.add.rectangle(318, GRID.y + top, 2, thumb, 0xf8d858).setOrigin(0));
    }
  }

  private drawPreview(): void {
    const option = this.shown.at(this.cursor);
    this.panel(108, 155, 210, 23, 0x205c80, 0x203048);
    this.image(8, 173, "cursor_reverse");
    this.text(14, 167, "Back", 60, TextStyle.MESSAGE);
    if (!option) {
      this.clearSprite();
      return;
    }

    const { speciesId, source, note, hasWon } = option;
    const species = getPokemonSpecies(speciesId);
    const bonus = isFromLastRun(option) ? ". Perfect IVs from your last run, and you pick its nature" : "";
    this.text(113, 155, `${SOURCE_NAMES[source]}${bonus}`, 48, TextStyle.SUMMARY_GOLD);
    // Up to two lines
    this.text(113, 162, note, 48, TextStyle.MESSAGE).setWordWrapWidth(1220).setLineSpacing(-6);
    this.text(9, 7, `No. ${`${speciesId % 2000}`.padStart(4, "0")}`, 54, TextStyle.MESSAGE);
    const name = this.text(54, 90, species.name, 72).setOrigin(0.5, 0);
    if (hasWon) {
      this.image(54 + name.displayWidth / 2 + 6, 97, "shiny_star_small").setTint(STAR_TINT);
    }
    [species.type1, species.type2]
      .filter(type => type !== null)
      .forEach((type, index) => {
        this.image(88, 13 + index * 11, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase()).setScale(0.8);
      });
    this.text(9, 105, `Ability: ${allAbilities[species.getAbility(0)].name}`, 48);
    species.baseStats.forEach((value, index) => {
      const x = 9 + (index % 3) * 32;
      this.text(x, 116 + Math.floor(index / 3) * 9, `${STAT_LABELS[index]} ${value}`, 48);
    });
    const moves = species
      .getLevelMoves()
      .filter(([level]) => level > 0 && level <= STARTING_LEVEL)
      .map(([, moveId]) => allMoves[moveId].name);
    this.text(9, 134, [...new Set(moves)].slice(-4).join(", "), 48).setWordWrapWidth(560);
    if (hasHiddenAbility(speciesId)) {
      const isUnlocked = this.system.hiddenAbilityUnlocks?.includes(speciesId);
      const hidden = isUnlocked ? allAbilities[species.abilityHidden].name : "start with it and win";
      if (isUnlocked) {
        this.highlight(9, 152, `Hidden: ${hidden}`, 48);
      } else {
        this.text(9, 152, `Hidden: ${hidden}`, 48).setAlpha(0.7);
      }
    }
    void this.showSprite(speciesId, source === "locked", hasWon);
  }

  private async showSprite(speciesId: SpeciesId, isLocked: boolean, isShiny: boolean): Promise<void> {
    if (this.previewed === speciesId) {
      return;
    }
    this.clearSprite();
    this.previewed = speciesId;
    const species = getPokemonSpecies(speciesId);
    await species.loadAssets(false, 0, isShiny, 0, true);
    // The player may have moved on, or left, while it was loading.
    if (this.previewed !== speciesId) {
      return;
    }
    const key = species.getSpriteKey(false, 0, isShiny, 0);
    this.sprite = globalScene.add.sprite(54, 88, key).setOrigin(0.5, 1);
    this.sprite.setScale(Math.min(1, 68 / this.sprite.height));
    if (isLocked) {
      this.sprite.setTint(0x101820);
    } else if (isShiny) {
      // The colors of many shiny Pokemon are not in the picture itself.
      this.sprite
        .setPipeline(globalScene.spritePipeline, { tone: [0, 0, 0, 0], ignoreTimeTint: true })
        .setPipelineData("spriteKey", key)
        .setPipelineData("shiny", true)
        .setPipelineData("variant", 0);
    }
    this.root.add(this.sprite);
    this.sprite.play(key);
  }

  private clearSprite(): void {
    this.previewed = null;
    this.sprite?.destroy();
    this.sprite = null;
  }

  // #endregion
  // #region Input

  protected press(button: Button): boolean {
    if (button === Button.CANCEL) {
      this.finish({ kind: "back" });
      return true;
    }
    return this.filterCursor === null ? this.pressInGrid(button) : this.pressInFilters(button, this.filterCursor);
  }

  private pressInFilters(button: Button, index: number): boolean {
    switch (button) {
      case Button.ACTION:
        this.finish({ kind: "filter", id: FILTERS[index] });
        return true;
      case Button.LEFT:
        return this.moveToFilter((index + FILTERS.length - 1) % FILTERS.length);
      case Button.RIGHT:
        return this.moveToFilter((index + 1) % FILTERS.length);
      case Button.DOWN:
        return this.shown.length > 0 && this.moveTo(this.cursor);
      default:
        return false;
    }
  }

  private pressInGrid(button: Button): boolean {
    const last = this.shown.length - 1;
    switch (button) {
      case Button.ACTION: {
        const option = this.shown.at(this.cursor);
        if (!option || option.source === "locked") {
          globalScene.ui.playError();
          return false;
        }
        this.finish({ kind: "pick", option });
        return true;
      }
      case Button.UP:
        return this.cursor < COLUMNS
          ? this.moveToFilter(Math.min(Math.floor(((this.cursor % COLUMNS) * CELL) / FILTER_WIDTH), FILTERS.length - 1))
          : this.moveTo(this.cursor - COLUMNS);
      case Button.DOWN: {
        const isLastRow = Math.floor(this.cursor / COLUMNS) === Math.floor(last / COLUMNS);
        return !isLastRow && this.moveTo(Math.min(this.cursor + COLUMNS, last));
      }
      case Button.LEFT:
        return this.cursor > 0 && this.moveTo(this.cursor - 1);
      case Button.RIGHT:
        return this.cursor < last && this.moveTo(this.cursor + 1);
      default:
        return false;
    }
  }

  public override get isScrollable(): boolean {
    return true;
  }

  public override scrollBy(rows: number): void {
    const lastScroll = Math.max(Math.ceil(this.shown.length / COLUMNS) - ROWS, 0);
    const scroll = Phaser.Math.Clamp(this.scroll + rows, 0, lastScroll);
    if (scroll === this.scroll) {
      return;
    }
    this.scroll = scroll;
    // The cursor stays in view, in the same column.
    const column = this.cursor % COLUMNS;
    const row = Phaser.Math.Clamp(Math.floor(this.cursor / COLUMNS), scroll, scroll + ROWS - 1);
    this.cursor = Math.min(row * COLUMNS + column, this.shown.length - 1);
    this.refresh();
  }

  private moveTo(cursor: number): boolean {
    this.filterCursor = null;
    this.cursor = cursor;
    this.refresh();
    return true;
  }

  private moveToFilter(index: number): boolean {
    this.filterCursor = index;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const first = this.scroll * COLUMNS;
    const cells = this.shown.slice(first, first + COLUMNS * ROWS).map((_, index) => ({
      x: GRID.x + (index % COLUMNS) * CELL,
      y: GRID.y + Math.floor(index / COLUMNS) * CELL,
      width: CELL,
      height: CELL,
      selected: this.filterCursor === null && this.cursor === first + index,
      select: () => this.moveTo(first + index),
    }));
    // Filters open at once: they only lead to a list.
    const filters = FILTERS.map((id, index) => ({
      x: GRID.x + index * FILTER_WIDTH,
      y: 1,
      width: FILTER_WIDTH,
      height: 16,
      selected: false,
      select: () => {
        this.filterCursor = index;
        this.finish({ kind: "filter", id });
      },
      direct: true,
    }));
    const goBack = () => this.finish({ kind: "back" });
    return [
      ...cells,
      ...filters,
      { x: 0, y: 164, width: 60, height: 16, selected: true, select: goBack, confirm: goBack },
    ];
  }

  // #endregion
}

function toOptions<K extends string>(names: Readonly<Record<K, string>>): MenuOption<K>[] {
  return (Object.keys(names) as K[]).map(value => ({ label: names[value], value }));
}

/** Ask for a name in the Pokedex search box. Evolved forms lead to the starter they evolve from. */
function askForName(): Promise<string> {
  const { ui } = globalScene;
  return new Promise(resolve => {
    const close = (name: string) => {
      const species = allSpecies.find(candidate => candidate.name === name);
      ui.revertMode().then(() => resolve(species ? getPokemonSpecies(getFirstStage(species.speciesId)).name : ""));
    };
    const buttonActions = [(encoded: string) => close(decodeURIComponent(escape(atob(encoded)))), () => close("")];
    ui.setOverlayMode(UiMode.POKEDEX_SCAN, { buttonActions }, "", FilterTextRow.NAME);
  });
}
