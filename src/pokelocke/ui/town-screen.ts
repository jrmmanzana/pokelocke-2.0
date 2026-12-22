/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { TextStyle } from "#enums/text-style";
import { getNextChallenge } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { formatPrice } from "#pokelocke/ui/format";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { getTypeName } from "#pokelocke/ui/menu";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";

export type TownPlace = "center" | "mart" | "pc" | "leave" | "bag" | "memorial";

interface Place {
  id: TownPlace;
  name: string;
  texture: string;
  /** Centre of the bottom edge. */
  x: number;
  y: number;
}

const PLACES: readonly Place[] = [
  { id: "center", name: "Pokemon Center", texture: "pokelocke_center", x: 45, y: 108 },
  { id: "mart", name: "Pokemart", texture: "pokelocke_mart", x: 121, y: 108 },
  { id: "pc", name: "PC", texture: "pokelocke_pc", x: 197, y: 108 },
  { id: "leave", name: "Head out", texture: "pokelocke_gate", x: 279, y: 108 },
  { id: "bag", name: "Bag", texture: "pokelocke_bag", x: 24, y: 175 },
  { id: "memorial", name: "Memorial", texture: "pokelocke_memorial", x: 64, y: 175 },
];
const TOP_ROW = 4;

/** The town square: every service is a place to click on. */
export class TownScreen extends PokelockeScreen<TownPlace> {
  private cursor = 0;

  constructor(private readonly session: PokelockeSessionData) {
    super("town");
    this.root.add(globalScene.add.image(0, 0, "pokelocke_town").setOrigin(0));
  }

  protected draw(): void {
    PLACES.forEach((place, index) => {
      const isSelected = index === this.cursor;
      const image = this.image(place.x, place.y, place.texture).setOrigin(0.5, 1);
      if (isSelected) {
        globalScene.tweens.add({ targets: image, y: place.y - 3, duration: 260, yoyo: true, repeat: -1 });
        const arrow = this.image(place.x, place.y - image.height - 6, "cursor").setAngle(90);
        globalScene.tweens.add({ targets: arrow, y: arrow.y - 3, duration: 260, yoyo: true, repeat: -1 });
      }
    });
    this.drawParty();
    this.drawHeader();
    this.drawDescription();
  }

  /** The party waits on the road. */
  private drawParty(): void {
    globalScene.getPlayerParty().forEach((pokemon, index) => {
      const { speciesId } = pokemon.species;
      const icon = addSpeciesIcon(104 + index * 26, 121, speciesId, {
        female: pokemon.gender === 1,
        formIndex: pokemon.formIndex,
        shiny: pokemon.shiny,
        variant: pokemon.variant,
      });
      this.add(icon.setScale(0.8));
    });
  }

  private drawHeader(): void {
    const { session } = this;
    this.add(addWindow(0, 0, 320, 20));
    this.text(8, 5, `Badges ${session.badges}/8`, 60);
    this.text(86, 5, `Level cap ${session.currentLevelCap}`, 60);
    this.text(312, 5, formatPrice(globalScene.money), 60, TextStyle.MONEY_WINDOW).setOrigin(1, 0);
  }

  private drawDescription(): void {
    const place = PLACES[this.cursor];
    this.add(addWindow(88, 138, 230, 40));
    this.text(96, 143, place.name, 66, TextStyle.SUMMARY_GOLD);
    this.text(96, 156, this.describe(place.id), 54).setWordWrapWidth(1290);
  }

  private describe(place: TownPlace): string {
    const { session } = this;
    const party = globalScene.getPlayerParty();
    switch (place) {
      case "center": {
        const hurt = party.filter(pokemon => pokemon.hp < pokemon.getMaxHp()).length;
        return hurt > 0 ? `Heal your party. ${hurt} of them could use it.` : "Your party is in perfect shape.";
      }
      case "mart":
        return "Balls, medicine, held items, TMs and evolutions.";
      case "pc":
        return `Your party and box: level up, swap moves and give items. ${session.livingBox.length} in the box.`;
      case "bag":
        return `${session.bag.reduce((total, entry) => total + entry.quantity, 0)} items.`;
      case "memorial":
        return session.deathBox.length === 0 ? "Nobody has fallen yet." : `${session.deathBox.length} have fallen.`;
      case "leave": {
        const challenge = getNextChallenge(session);
        const types =
          session.badges >= 8
            ? session.generatedPlan.eliteFourTypes.map(getTypeName).join(", ")
            : challenge?.type === undefined
              ? ""
              : getTypeName(challenge.type);
        return `Up ahead: ${challenge?.label ?? "the unknown"}${types && ` (${types})`}.`;
      }
    }
  }

  protected press(button: Button): boolean {
    const isTopRow = this.cursor < TOP_ROW;
    switch (button) {
      case Button.ACTION:
        this.finish(PLACES[this.cursor].id);
        return true;
      case Button.LEFT:
        return this.moveTo((this.cursor + PLACES.length - 1) % PLACES.length);
      case Button.RIGHT:
        return this.moveTo((this.cursor + 1) % PLACES.length);
      case Button.DOWN:
        return isTopRow && this.moveTo(this.cursor === 0 ? TOP_ROW : TOP_ROW + 1);
      case Button.UP:
        return !isTopRow && this.moveTo(this.cursor - TOP_ROW);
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
    return PLACES.map((place, index) => {
      const { width, height } = globalScene.textures.getFrame(place.texture);
      return {
        x: place.x - width / 2,
        y: place.y - height,
        width,
        height,
        selected: this.cursor === index,
        select: () => this.moveTo(index),
      };
    });
  }
}
