/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getGenderColor, getGenderSymbol } from "#data/gender";
import { getNatureName } from "#data/nature";
import { Button } from "#enums/buttons";
import { PokemonType } from "#enums/pokemon-type";
import { getShortenedStatKey, type PermanentStat, Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { createHpBar } from "#pokelocke/ui/hp-bar";
import { addPokemonIcon, getItemFrame } from "#pokelocke/ui/icons";
import { MoveButton } from "#pokelocke/ui/move-button";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { getHeldItem } from "#pokelocke/ui/team-column";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";
import i18next from "i18next";

const PORTRAIT = { x: 4, y: 21, width: 104, height: 155 };
const DETAILS = { x: 111, y: 20, width: 206, height: 157 };
const PICTURE_SIZE = 78;
const STATS: readonly PermanentStat[] = [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.SPD];

/** Everything about one Pokemon, with the rest of its team one button press away. */
export class SummaryScreen extends PokelockeScreen<void> {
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
    this.panel(0, 0, 320, 17, 0x205048, 0x183830);
    this.image(8, 8.5, "cursor_reverse");
    this.text(16, 2.5, "Pokémon info", 66, TextStyle.MESSAGE);
    if (this.team.length > 1) {
      this.text(312, 3.5, `${this.index + 1}/${this.team.length}  Next >`, 60, TextStyle.MESSAGE).setOrigin(1, 0);
    }
    this.drawPortrait(pokemon);
    this.drawDetails(pokemon);
  }

  private drawPortrait(pokemon: PlayerPokemon): void {
    const { x, y, width, height } = PORTRAIT;
    const middle = x + width / 2;
    this.add(addWindow(x, y, width, height));
    const name = this.text(x + 8, y + 5, pokemon.getNameToRender(), 66);
    name.setScale(Math.min(name.scaleX, (name.scaleX * 60) / name.displayWidth), name.scaleY);
    this.text(x + 9 + name.displayWidth, y + 5, getGenderSymbol(pokemon.gender), 60).setColor(
      getGenderColor(pokemon.gender),
    );
    this.text(x + width - 8, y + 6, `Lv${pokemon.level}`, 60).setOrigin(1, 0);

    // The picture, on the kind of striped ground that the handheld games use
    const top = y + 18;
    this.panel(x + 7, top, width - 14, PICTURE_SIZE, 0xd8f0e0, 0x90b8a8);
    for (let line = 3; line < PICTURE_SIZE; line += 6) {
      this.add(globalScene.add.rectangle(x + 8, top + line, width - 16, 3, 0xc8e8d4).setOrigin(0));
    }
    this.drawPicture(pokemon, middle, top + PICTURE_SIZE / 2);

    const types = pokemon.getTypes(true);
    types.forEach((type, index) => {
      const offset = (index - (types.length - 1) / 2) * 34;
      this.image(middle + offset, y + 105, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase());
    });
    this.add(createHpBar(x + 8, y + 116, width - 16, pokemon.getHpRatio(true)));
    this.text(x + width - 8, y + 124, `${pokemon.hp}/${pokemon.getMaxHp()}`, 60).setOrigin(1, 0);
    if (pokemon.status || pokemon.isFainted()) {
      const status = pokemon.isFainted() ? StatusEffect.FAINT : pokemon.status!.effect;
      this.image(x + 19, y + 129, getLocalizedSpriteKey("statuses"), StatusEffect[status].toLowerCase());
    }
    const nature = getNatureName(pokemon.getNature(), true, true, true);
    this.text(middle, y + 142, nature, 48).setOrigin(0.5);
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
    this.add(addWindow(DETAILS.x, DETAILS.y, DETAILS.width, DETAILS.height));

    const width = (right - left) / STATS.length;
    STATS.forEach((stat, index) => {
      const x = left + index * width;
      this.panel(x, 27, width - 2, 19, 0xe4e8f0, 0xa8b0c8);
      this.text(x + width / 2 - 1, 32, i18next.t(getShortenedStatKey(stat)), 45)
        .setOrigin(0.5)
        .setColor("#606880");
      this.text(x + width / 2 - 1, 40, `${pokemon.getStat(stat, false)}`, 60).setOrigin(0.5);
    });

    const ability = pokemon.getAbility();
    this.heading(left, 49, "Ability", 48);
    this.highlight(left + 30, 48, ability.name, 60);
    this.text(left, 59, ability.description, 48).setWordWrapWidth((right - left) * 6);

    const heldItem = getHeldItem(pokemon);
    this.heading(left, 87, "Item", 48);
    if (heldItem) {
      this.image(left + 36, 91, "items", getItemFrame(heldItem)).setScale(0.45);
    }
    this.text(left + (heldItem ? 45 : 30), 86, heldItem ? getPokelockeItemLabel(heldItem) : "None", 60);

    this.heading(left, 98, "Moves", 48);
    const buttonWidth = (right - left) / 2 - 1;
    for (let index = 0; index < 4; index++) {
      const move = pokemon.moveset.at(index);
      const x = left + (index % 2) * (buttonWidth + 2);
      const y = 107 + Math.floor(index / 2) * 31;
      const content = move && {
        name: move.getName(),
        type: pokemon.getMoveType(move.getMove()),
        pp: `${move.getMovePp() - move.ppUsed}/${move.getMovePp()}`,
        isOutOfPp: move.isOutOfPp(),
      };
      this.add(new MoveButton(x, y, buttonWidth, 29, content ?? null));
    }
  }

  protected press(button: Button): boolean {
    const { length } = this.team;
    switch (button) {
      case Button.ACTION:
      case Button.CANCEL:
        this.finish();
        return true;
      case Button.UP:
      case Button.LEFT:
        return length > 1 && this.moveTo((this.index + length - 1) % length);
      case Button.DOWN:
      case Button.RIGHT:
        return length > 1 && this.moveTo((this.index + 1) % length);
      default:
        return false;
    }
  }

  private moveTo(index: number): boolean {
    this.index = index;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const back = { x: 0, y: 0, width: 110, height: 17, selected: true, select: () => {}, confirm: () => this.finish() };
    const next = () => void this.press(Button.DOWN);
    return [back, { x: 270, y: 0, width: 50, height: 17, selected: false, direct: true, select: next }];
  }
}
