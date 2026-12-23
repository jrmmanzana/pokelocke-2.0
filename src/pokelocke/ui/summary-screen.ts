/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getGenderColor, getGenderSymbol } from "#data/gender";
import { getNatureName } from "#data/nature";
import { Button } from "#enums/buttons";
import { MoveCategory } from "#enums/move-category";
import { PokemonType } from "#enums/pokemon-type";
import { getShortenedStatKey, type PermanentStat, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import type { PokemonMove } from "#moves/pokemon-move";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { createHpBar } from "#pokelocke/ui/hp-bar";
import { addPokemonIcon, getItemFrame } from "#pokelocke/ui/icons";
import { MoveButton } from "#pokelocke/ui/move-button";
import { createPlate, shrinkToFit } from "#pokelocke/ui/party-card";
import { DARK, PokelockeScreen } from "#pokelocke/ui/screen";
import { getHeldItem } from "#pokelocke/ui/team-column";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";
import i18next from "i18next";

const PORTRAIT = { x: 4, y: 21, width: 104, height: 155 };
const DETAILS = { x: 111, y: 20, width: 206, height: 157 };
const PICTURE_SIZE = 78;
const MOVE_SLOTS = 4;
const STATS: readonly PermanentStat[] = [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD];

const ABILITY_AREA = { y: 48, height: 56 };
const MOVES = { y: 107, columns: 2, height: 29, spacing: 31 };

/** Everything about one Pokemon. Pointing at a move shows what it does. The rest of the team is one button press away. */
export class SummaryScreen extends PokelockeScreen<void> {
  /** The move that is pointed at, if any. */
  private moveIndex: number | null = null;

  constructor(
    private readonly team: readonly PlayerPokemon[],
    /** Who is on show. */
    public index: number,
  ) {
    super("summary");
    this.root.add(globalScene.add.image(0, 0, "party_bg").setOrigin(0));
  }

  protected draw(): void {
    const pokemon = this.team[this.index];
    this.panel(0, 0, 320, 17, DARK.title, DARK.outline);
    this.image(8, 8.5, "cursor_reverse");
    this.text(16, 2.5, "Pokémon info", 66, TextStyle.MESSAGE);
    if (this.team.length > 1) {
      this.text(312, 3.5, `${this.index + 1}/${this.team.length}  Next >`, 60, TextStyle.MESSAGE).setOrigin(1, 0);
    }
    this.drawPortrait(pokemon);
    this.drawDetails(pokemon);
  }

  private drawPortrait(pokemon: PlayerPokemon): void {
    const { x, y, width } = PORTRAIT;
    const middle = x + width / 2;
    this.add(createPlate(PORTRAIT));
    const name = this.lightText(x + 8, y + 5, pokemon.getNameToRender(), 66);
    name.setScale(Math.min(name.scaleX, (name.scaleX * 60) / name.displayWidth), name.scaleY);
    this.lightText(x + 9 + name.displayWidth, y + 5, getGenderSymbol(pokemon.gender), 60).setColor(
      getGenderColor(pokemon.gender),
    );
    this.lightText(x + width - 8, y + 6, `Lv${pokemon.level}`, 60).setOrigin(1, 0);

    // The picture, on striped ground like that of the handheld games
    const top = y + 18;
    this.panel(x + 7, top, width - 14, PICTURE_SIZE, 0x2c5a78, DARK.wellLine);
    for (let line = 3; line < PICTURE_SIZE; line += 6) {
      this.add(globalScene.add.rectangle(x + 8, top + line, width - 16, 3, 0x34688a).setOrigin(0));
    }
    this.drawPicture(pokemon, middle, top + PICTURE_SIZE / 2);

    const types = pokemon.getTypes(true);
    types.forEach((type, index) => {
      const offset = (index - (types.length - 1) / 2) * 34;
      this.image(middle + offset, y + 105, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase());
    });
    this.add(createHpBar(x + 8, y + 116, width - 16, pokemon.getHpRatio(true)));
    this.lightText(x + width - 8, y + 124, `${pokemon.hp}/${pokemon.getMaxHp()}`, 60).setOrigin(1, 0);
    if (pokemon.status || pokemon.isFainted()) {
      const status = pokemon.isFainted() ? StatusEffect.FAINT : pokemon.status!.effect;
      this.image(x + 19, y + 129, getLocalizedSpriteKey("statuses"), StatusEffect[status].toLowerCase());
    }
    const nature = getNatureName(pokemon.getNature(), true, true, true);
    this.lightText(middle, y + 142, nature, 48).setOrigin(0.5);
  }

  private drawPicture(pokemon: PlayerPokemon, x: number, y: number): void {
    const key = pokemon.getSpriteKey(true);
    if (!globalScene.textures.exists(key)) {
      // Pokemon from the box have not been in battle yet. Their icon stands in until the picture is there.
      this.add(addPokemonIcon(x, y, pokemon));
      void pokemon.loadAssets().then(() => {
        if (this.isWaiting && this.team[this.index] === pokemon && globalScene.textures.exists(key)) {
          this.refresh();
        }
      });
      return;
    }
    const picture = globalScene.addPokemonSprite(pokemon, x, y, key, undefined, false, true);
    if (globalScene.anims.exists(key)) {
      picture.play(key);
    }
    picture.setPipelineData("spriteKey", key);
    // It is daytime in here, whatever it is outside.
    picture.setPipelineData("ignoreTimeTint", true);
    picture.setPipelineData("shiny", pokemon.shiny);
    picture.setPipelineData("variant", pokemon.variant);
    this.add(picture).setScale(Math.min(1, (PICTURE_SIZE - 4) / Math.max(picture.width, picture.height)));
  }

  private drawDetails(pokemon: PlayerPokemon): void {
    const left = DETAILS.x + 8;
    const right = DETAILS.x + DETAILS.width - 8;
    this.add(createPlate(DETAILS));

    const width = (right - left) / STATS.length;
    STATS.forEach((stat, index) => {
      const x = left + index * width;
      this.panel(x, 27, width - 2, 19, DARK.well, DARK.wellLine);
      this.lightText(x + width / 2 - 1, 32, i18next.t(getShortenedStatKey(stat)), 45)
        .setOrigin(0.5)
        .setColor("#a8b0d8");
      this.lightText(x + width / 2 - 1, 40, `${pokemon.getStat(stat, false)}`, 60).setOrigin(0.5);
    });

    const move = this.moveIndex !== null && pokemon.moveset.at(this.moveIndex);
    if (move) {
      this.drawMove(pokemon, move, left, right);
    } else {
      this.drawAbilityAndItem(pokemon, left, right);
    }

    this.darkHeading(left, 98, "Moves", 48);
    this.lightText(right, 98, move ? "" : "Point at a move for its power", 42)
      .setOrigin(1, 0)
      .setAlpha(0.6);
    for (let index = 0; index < MOVE_SLOTS; index++) {
      const known = pokemon.moveset.at(index);
      const { x, y, width: buttonWidth, height } = this.getMoveArea(index);
      const content = known && {
        name: known.getName(),
        type: pokemon.getMoveType(known.getMove()),
        pp: `${known.getMovePp() - known.ppUsed}/${known.getMovePp()}`,
        isOutOfPp: known.isOutOfPp(),
      };
      const button = new MoveButton(x, y, buttonWidth, height, content ?? null, true);
      this.add(button.setSelected(index === this.moveIndex));
    }
  }

  private drawAbilityAndItem(pokemon: PlayerPokemon, left: number, right: number): void {
    const ability = pokemon.getAbility();
    this.darkHeading(left, 49, "Ability", 48);
    this.lightText(left + 30, 48, ability.name, 60)
      .setColor("#88f0a8")
      .setShadowColor("#185838");
    this.lightText(left, 59, ability.description, 48).setWordWrapWidth((right - left) * 6);

    const heldItem = getHeldItem(pokemon);
    this.darkHeading(left, 87, "Item", 48);
    if (heldItem) {
      this.image(left + 36, 91, "items", getItemFrame(heldItem)).setScale(0.45);
    }
    this.lightText(left + (heldItem ? 45 : 30), 86, heldItem ? getPokelockeItemLabel(heldItem) : "None", 60);
    if (globalScene.pokelocke?.battlePowers?.includes("tera")) {
      const type = PokemonType[pokemon.getTeraType()].toLowerCase();
      this.image(right - 14, 91, getLocalizedSpriteKey("types"), type).setScale(0.8);
      this.darkHeading(right - 48, 87, "Tera", 48);
    }
  }

  private drawMove(pokemon: PlayerPokemon, pokemonMove: PokemonMove, left: number, right: number): void {
    const move = pokemonMove.getMove();
    const type = PokemonType[pokemon.getMoveType(move)].toLowerCase();
    this.image(right - 46, 53, getLocalizedSpriteKey("types"), type).setScale(0.8);
    this.image(right - 14, 53, "categories", MoveCategory[move.category].toLowerCase()).setScale(0.8);
    shrinkToFit(this.darkHeading(left, 48, move.name, 66), right - left - 64);

    // Moves without power or that never miss have -1 here.
    const show = (value: number, unit = "") => (value > 0 ? `${value}${unit}` : "---");
    const facts = [`Power  ${show(move.power)}`, `Accuracy  ${show(move.accuracy, "%")}`];
    const width = (right - left) / facts.length;
    facts.forEach((fact, index) => {
      this.panel(left + index * width, 60, width - 2, 11, DARK.well, DARK.wellLine);
      this.lightText(left + (index + 0.5) * width - 1, 65.5, fact, 60).setOrigin(0.5);
    });
    this.lightText(left, 73, move.effect, 48).setWordWrapWidth((right - left) * 6);
  }

  private getMoveArea(index: number) {
    const { y, columns, height, spacing } = MOVES;
    const left = DETAILS.x + 8;
    const width = (DETAILS.width - 16) / columns - 1;
    return { x: left + (index % columns) * (width + 2), y: y + Math.floor(index / columns) * spacing, width, height };
  }

  protected press(button: Button): boolean {
    const { length } = this.team;
    if (this.moveIndex !== null && button !== Button.CANCEL) {
      return this.pressOnMove(button, this.moveIndex);
    }
    switch (button) {
      case Button.CANCEL:
        this.finish();
        return true;
      case Button.ACTION:
      case Button.DOWN:
        return this.pointAtMove(0);
      case Button.UP:
      case Button.LEFT:
        return length > 1 && this.moveTo((this.index + length - 1) % length);
      case Button.RIGHT:
        return length > 1 && this.moveTo((this.index + 1) % length);
      default:
        return false;
    }
  }

  private pressOnMove(button: Button, index: number): boolean {
    const { columns } = MOVES;
    switch (button) {
      case Button.UP:
        return this.pointAtMove(index >= columns ? index - columns : null);
      case Button.DOWN:
        return this.pointAtMove(index + columns);
      case Button.LEFT:
        return index % columns > 0 && this.pointAtMove(index - 1);
      case Button.RIGHT:
        return index % columns < columns - 1 && this.pointAtMove(index + 1);
      default:
        return false;
    }
  }

  /** @returns Whether there is such a move */
  private pointAtMove(index: number | null): boolean {
    if (index !== null && index >= this.team[this.index].moveset.length) {
      return false;
    }
    this.moveIndex = index;
    this.refresh();
    return true;
  }

  private moveTo(index: number): boolean {
    this.index = index;
    this.moveIndex = null;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const back = { x: 0, y: 0, width: 110, height: 17, selected: true, select: () => {}, confirm: () => this.finish() };
    const next = () => void this.moveTo((this.index + 1) % this.team.length);
    const spots: Hotspot[] = [back];
    if (this.team.length > 1) {
      spots.push({ x: 250, y: 0, width: 70, height: 17, selected: false, direct: true, select: next });
    }
    // Pointing at the ability and item brings them back.
    const above = { x: DETAILS.x, width: DETAILS.width, ...ABILITY_AREA };
    const select = () => void this.pointAtMove(null);
    spots.push({ ...above, selected: this.moveIndex === null, select, confirm: () => {} });
    this.team[this.index].moveset.forEach((_, index) => {
      spots.push({
        ...this.getMoveArea(index),
        selected: this.moveIndex === index,
        select: () => this.pointAtMove(index),
        confirm: () => {},
      });
    });
    return spots;
  }
}

/** Show the summary of a Pokemon until the player is done, on top of the screen that is open. */
export async function showSummary(pokemon: PlayerPokemon, team: readonly PlayerPokemon[] = [pokemon]): Promise<void> {
  const screen = new SummaryScreen(team, team.indexOf(pokemon));
  await screen.ask();
  screen.close();
}
