/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { TextStyle } from "#enums/text-style";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { healParty } from "#pokelocke/town/pokemon-center";
import { formatPrice } from "#pokelocke/ui/format";
import { addSpeciesIcon, getItemFrame } from "#pokelocke/ui/icons";
import { JourneyStrip } from "#pokelocke/ui/journey-strip";
import { createProfessorPicture, PROFESSOR_BASE, PROFESSOR_SPRITE } from "#pokelocke/ui/professor-picture";
import { DARK, PokelockeScreen } from "#pokelocke/ui/screen";
import { TeamColumn } from "#pokelocke/ui/team-column";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";

/** What there is to win in a battle that can be turned down. */
export interface BattleOffer {
  /** How many Pokemon the other side has. */
  team: number;
  prize: { itemId: string; quantity: number };
  money: number;
}

export interface EncounterOption<T> {
  label: string;
  value: T;
  /** Short text on the right, such as a price. */
  detail?: string;
  /** Takes the place of what the person says while the cursor is here. */
  description?: string;
  /** Frame in the `items` atlas. */
  icon?: string;
  species?: SpeciesId;
  type?: PokemonType;
  dimmed?: boolean;
}

const HEAL_STEPS = 20;
const HEAL_STEP_DURATION = 40;
const HEAL_PAUSE = 600;

const FLOOR = 131;
const PERSON_X = 130;
/** How far two people stand from where one would. */
const PAIR_OFFSET = 17;
const DIALOGUE = { x: 2, y: 137, width: 316, height: 41 };
/** Room for three lines of what is being said. */
const SPEECH_HEIGHT = 32;
const OFFER = { x: 212, y: 18, width: 104, height: 64 };
const LIST = { right: 316, bottom: 134, width: 152 };
const ROW_HEIGHT = 16;
const PADDING = 5;

/** Somebody standing on the road, with what they say in a box below them. Picks resolve with the place in the list. */
export class EncounterScreen extends PokelockeScreen<number> {
  private message = "";
  private options: readonly EncounterOption<unknown>[] = [];
  private cursor = 0;
  private readonly said: string[] = [];
  /** Whether there is nothing to press, for as long as it takes to draw that. */
  private isIdle = false;
  private offer: BattleOffer | null = null;
  private readonly team = new TeamColumn(3, 34, true);

  private constructor(
    public readonly speaker: string,
    public readonly spriteKeys: readonly string[],
  ) {
    super("encounter");
    this.root.add(globalScene.add.image(0, 0, "pokelocke_road").setOrigin(0));
    spriteKeys.forEach((spriteKey, index) => {
      const x = PERSON_X + (spriteKeys.length > 1 ? PAIR_OFFSET * (index * 2 - 1) : 0);
      this.root.add(globalScene.add.ellipse(x, FLOOR - 1, 52, 9, 0x000000, 0.22));
      const [firstFrame] = globalScene.textures.get(spriteKey).getFrameNames().sort();
      this.root.add(globalScene.add.sprite(x, FLOOR, spriteKey, firstFrame).setOrigin(0.5, 1));
    });
    this.syncTeam();
    this.root.add(this.team);
    const { pokelocke } = globalScene;
    if (pokelocke) {
      this.root.add(new JourneyStrip(319, 1, { align: "right" }).show(pokelocke));
    }
  }

  /** Bring the list of the team up to date after somebody joined, left or was healed. */
  public syncTeam(): void {
    this.team.sync(globalScene.pokelocke?.progress.nextBattleIndex ?? 0);
  }

  /** Heal the party, with its HP going back up in the list of the team. */
  public async healTeam(): Promise<void> {
    const wounded = globalScene.getPlayerParty().map(pokemon => ({ pokemon, start: pokemon.hp }));
    globalScene.playSound("se/restore");
    for (let step = 1; step <= HEAL_STEPS; step++) {
      for (const { pokemon, start } of wounded.filter(({ start: hp }) => hp > 0)) {
        pokemon.hp = Math.round(start + ((pokemon.getMaxHp() - start) * step) / HEAL_STEPS);
      }
      this.syncTeam();
      await new Promise<void>(resolve => globalScene.time.delayedCall(HEAL_STEP_DURATION, resolve));
    }
    healParty();
    this.syncTeam();
    await new Promise<void>(resolve => globalScene.time.delayedCall(HEAL_PAUSE, resolve));
  }

  /** Show what a battle is about for as long as the player is thinking about it. */
  public showOffer(offer: BattleOffer): void {
    this.offer = offer;
  }

  /** @param spriteKeys - Names of the trainer sprites, two at most */
  public static async open(speaker: string, ...spriteKeys: readonly string[]): Promise<EncounterScreen> {
    const missing = spriteKeys
      .map(key => (key === PROFESSOR_SPRITE ? PROFESSOR_BASE : key))
      .filter(key => !globalScene.textures.exists(key));
    if (missing.length > 0) {
      await new Promise<void>(resolve => {
        for (const key of missing) {
          globalScene.loadAtlas(key, "trainer");
        }
        globalScene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        if (!globalScene.load.isLoading()) {
          globalScene.load.start();
        }
      });
    }
    if (spriteKeys.includes(PROFESSOR_SPRITE)) {
      createProfessorPicture();
    }
    const screen = new EncounterScreen(speaker, spriteKeys);
    screen.root.add(screen.layer);
    screen.refresh();
    return screen;
  }

  /** Say something that stays there until something else happens. There is nothing to press. */
  public wait(message: string): void {
    this.message = message;
    this.options = [];
    this.isIdle = true;
    this.refresh();
    this.isIdle = false;
  }

  /** Everything that was said since the last time somebody asked, for a friend who has not heard it. */
  public takeSaid(): string[] {
    return this.said.splice(0);
  }

  /** Say something, one page at a time. */
  public async talk(...pages: readonly string[]): Promise<void> {
    for (const page of pages) {
      this.said.push(page);
      this.message = page;
      this.options = [];
      await this.ask();
    }
  }

  /** Let the player pick something. The cancel button picks the last option, so put the way out there. */
  public async pick<T>(message: string, options: readonly EncounterOption<T>[]): Promise<T> {
    this.message = message;
    this.options = options;
    this.cursor = 0;
    return options[await this.ask()].value;
  }

  /** Stop waiting for an answer, because nobody needs it any more. */
  public dismiss(): void {
    if (this.isWaiting) {
      this.finish(0);
    }
  }

  protected draw(): void {
    // Folded out, it covers part of the scene, but never what is being said.
    this.root.bringToTop(this.team);
    this.root.bringToTop(this.layer);
    const { x, y, width, height } = DIALOGUE;
    this.add(addWindow(x, y, width, height));
    const name = this.text(14, 129, this.speaker, 60, TextStyle.MESSAGE);
    const plate = globalScene.add.nineslice(7, 125, "namebox", "1", name.displayWidth + 14, 16, 6, 6, 6, 6);
    this.layer.addAt(plate.setOrigin(0), 1);
    name.setPosition(14, 128);
    const said = this.options.at(this.cursor)?.description ?? this.message;
    if (this.text(11, 145, said, 64).setWordWrapWidth(1770).displayHeight > SPEECH_HEIGHT) {
      // Some abilities take a lot of explaining.
      (this.layer.last as Phaser.GameObjects.Text).destroy();
      this.text(11, 143, said, 48).setWordWrapWidth(1790).setLineSpacing(-4);
    }

    if (this.isIdle) {
      return;
    }
    if (this.options.length === 0) {
      const arrow = this.image(309, 170, "cursor_reverse").setAngle(-90).setTintFill(0xe83828);
      globalScene.tweens.add({ targets: arrow, y: 172, duration: 260, yoyo: true, repeat: -1 });
      return;
    }
    if (this.offer) {
      this.drawOffer(this.offer);
    }
    const list = this.getListArea();
    this.add(addWindow(list.x, list.y, list.width, list.height));
    this.options.forEach((option, index) => this.drawOption(option, index));
  }

  private drawOffer({ team, prize, money }: BattleOffer): void {
    const { x, y, width, height } = OFFER;
    this.add(addWindow(x, y, width, height));
    this.heading(x + 8, y + 5, "Pokemon", 54);
    for (let index = 0; index < team; index++) {
      this.image(x + 45 + index * 9, y + 10.5, "items", getItemFrame("poke-ball")).setScale(0.4);
    }
    this.heading(x + 8, y + 18, "If you win", 54);
    const { itemId, quantity } = prize;
    this.image(x + 15, y + 38, "items", getItemFrame(itemId)).setScale(0.6);
    this.text(x + 26, y + 33, `${getPokelockeItemLabel(itemId)}${quantity > 1 ? ` x${quantity}` : ""}`, 56);
    this.text(x + 26, y + 46, formatPrice(money), 56);
  }

  private getListArea() {
    const height = this.options.length * ROW_HEIGHT + PADDING * 2;
    return { x: LIST.right - LIST.width, y: LIST.bottom - height, width: LIST.width, height };
  }

  private drawOption({ label, detail, icon, species, type, dimmed }: EncounterOption<unknown>, index: number): void {
    const { x, y, width } = this.getListArea();
    const top = y + PADDING + index * ROW_HEIGHT;
    const middle = top + ROW_HEIGHT / 2;
    const alpha = dimmed ? 0.5 : 1;
    if (index === this.cursor) {
      this.add(globalScene.add.rectangle(x + 5, top, width - 10, ROW_HEIGHT, DARK.rowSelected).setOrigin(0));
      this.image(x + 10, middle, "cursor");
    }
    if (species !== undefined) {
      this.add(addSpeciesIcon(x + 25, middle - 2, species).setScale(0.6)).setAlpha(alpha);
    } else if (type !== undefined) {
      this.image(x + 27, middle, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase())
        .setScale(0.7)
        .setAlpha(alpha);
    } else if (icon) {
      this.image(x + 24, middle, "items", icon)
        .setScale(0.5)
        .setAlpha(alpha);
    }
    const hasPicture = species !== undefined || type !== undefined || icon !== undefined;
    this.text(x + (hasPicture ? 40 : 16), top + 3, label, 60).setAlpha(alpha);
    if (detail) {
      this.text(x + width - 9, top + 3, detail, 60)
        .setOrigin(1, 0)
        .setAlpha(alpha);
    }
  }

  protected press(button: Button): boolean {
    const { length } = this.options;
    switch (button) {
      case Button.ACTION:
        this.finish(this.cursor);
        return true;
      case Button.CANCEL:
        this.finish(Math.max(length - 1, 0));
        return true;
      case Button.UP:
        return length > 1 && this.moveTo((this.cursor + length - 1) % length);
      case Button.DOWN:
        return length > 1 && this.moveTo((this.cursor + 1) % length);
      default:
        return false;
    }
  }

  private moveTo(cursor: number): boolean {
    this.cursor = cursor;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    if (this.options.length === 0) {
      return [{ x: 0, y: 0, width: 320, height: 180, selected: true, select: () => {} }, this.team.getArrowHotspot()];
    }
    const { x, y, width } = this.getListArea();
    const rows = this.options.map((_, index) => ({
      x,
      y: y + PADDING + index * ROW_HEIGHT,
      width,
      height: ROW_HEIGHT,
      selected: index === this.cursor,
      select: () => this.moveTo(index),
    }));
    return [this.team.getArrowHotspot(), ...rows];
  }
}
