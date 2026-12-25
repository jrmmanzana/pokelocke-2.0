/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { PokemonType } from "#enums/pokemon-type";
import { TextStyle } from "#enums/text-style";
import { getUsefulEvolutionItems } from "#pokelocke/items/evolution-items";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { getUsefulPowerItems } from "#pokelocke/rules/power-gifts";
import { describeOpposition } from "#pokelocke/run/opposition-report";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getNextChallenge, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { getTownShop, type ShopSpecial, type TownShop } from "#pokelocke/town/town-shop";
import { getTownId, getTownName } from "#pokelocke/town/towns";
import { formatPrice } from "#pokelocke/ui/format";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { JourneyStrip } from "#pokelocke/ui/journey-strip";
import { getTypeName } from "#pokelocke/ui/menu";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getLocalizedSpriteKey } from "#utils/common";

export type TownPlace = "center" | "mart" | "pc" | "leave" | "bag" | "memorial" | "friend" | TownSwitch;
type TownSwitch = "autoHeal" | "autoLevel";

interface Place {
  id: Exclude<TownPlace, TownSwitch | "friend">;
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

/** Switches above the building whose work they do. */
const SWITCHES: readonly { id: TownSwitch; name: string; isDefault: boolean; building: number; effect: string }[] = [
  {
    id: "autoHeal",
    name: "Auto-heal",
    isDefault: true,
    building: 0,
    effect: "heal your party",
  },
  {
    id: "autoLevel",
    name: "Auto-level",
    isDefault: false,
    building: 2,
    effect: "raise your party to the level cap",
  },
];
/** Above the shop in a run for two, to trade and to see what the friend is up to. */
const FRIEND = { id: "friend", name: "Friend", building: 1 } as const;
type Sign = (typeof SWITCHES)[number] | typeof FRIEND;
const SWITCH = { y: 22, width: 62, height: 11 };

const DEFAULT_EXIT = { name: "Head out", texture: "pokelocke_gate" };
const EXITS: Partial<Record<PokelockeNodeKind, typeof DEFAULT_EXIT>> = {
  [PokelockeNodeKind.GYM]: { name: "Enter the Gym", texture: "pokelocke_gym" },
  [PokelockeNodeKind.EVIL_TEAM]: { name: "Storm the hideout", texture: "pokelocke_hideout" },
  [PokelockeNodeKind.ELITE_FOUR]: { name: "Enter the League", texture: "pokelocke_league" },
};

const SPECIAL_LABELS: Readonly<Record<ShopSpecial, string>> = {
  heldItems: "held items",
  tms: "TMs",
};

function describeShop({ isMall, special, heldItems, tms, evolutionItems, powerItems }: TownShop): string {
  if (isMall) {
    return "Every counter is open: held items, TMs, evolution items and more!";
  }
  const extras = [
    ...(evolutionItems.length > 0 ? ["evolution items"] : []),
    ...(powerItems.length > 0 ? ["items for your powers"] : []),
  ];
  if (special) {
    return `Balls and medicine. Only in this town: ${[SPECIAL_LABELS[special], ...extras].join(", ")}!`;
  }
  const others = [
    ...(heldItems.length > 0 ? [SPECIAL_LABELS.heldItems] : []),
    ...(tms.length > 0 ? [SPECIAL_LABELS.tms] : []),
    ...extras,
  ];
  return `${["Balls", "medicine", ...others].join(", ")}.`;
}

/** The town square: every service is a place to click on. */
export class TownScreen extends PokelockeScreen<TownPlace> {
  /** Index of a place, or of a switch after those. */
  private cursor = 0;

  /** What stands at the way out depends on where it leads. */
  private readonly places: readonly Place[];

  private readonly shop: TownShop;

  private readonly signs: readonly Sign[];

  constructor(private readonly session: PokelockeSessionData) {
    super("town");
    this.signs = session.coop ? [...SWITCHES, FRIEND] : SWITCHES;
    this.shop = getTownShop(
      session,
      globalScene.gameData.pokelocke,
      getUsefulEvolutionItems(session),
      getUsefulPowerItems(session),
    );
    const next = peekNextPokelockeBattle(session)?.node;
    const exit = (next && EXITS[next.kind]) ?? DEFAULT_EXIT;
    this.places = PLACES.map(place => {
      if (place.id === "mart" && this.shop.isMall) {
        return { ...place, name: "Mall", texture: "pokelocke_mall" };
      }
      return place.id === "leave" ? { ...place, ...exit } : place;
    });
    this.root.add(globalScene.add.image(0, 0, "pokelocke_town").setOrigin(0));
  }

  protected draw(): void {
    this.places.forEach((place, index) => {
      const isSelected = index === this.cursor;
      const image = this.image(place.x, place.y, place.texture).setOrigin(0.5, 1);
      if (isSelected) {
        // The gym has its sign drawn on top, so it stands still.
        if (place.texture !== EXITS[PokelockeNodeKind.GYM]?.texture) {
          globalScene.tweens.add({ targets: image, y: place.y - 3, duration: 260, yoyo: true, repeat: -1 });
        }
        const arrow = this.image(place.x, place.y - image.height - 6, "cursor_reverse")
          .setAngle(-90)
          .setTintFill(0xe83828);
        globalScene.tweens.add({ targets: arrow, y: arrow.y - 3, duration: 260, yoyo: true, repeat: -1 });
      }
    });
    this.drawSwitches();
    this.drawTownSign();
    this.drawShopNotice();
    this.drawGymType();
    this.drawParty();
    this.drawHeader();
    this.drawDescription();
  }

  private isOn({ id, isDefault }: (typeof SWITCHES)[number]): boolean {
    return globalScene.gameData.pokelocke[id] ?? isDefault;
  }

  private getFriendState(): "OFFER!" | "AWAY" | "READY" | "BUSY" {
    const { coop } = this.session;
    if (!getPvpHost()?.isGuestHere) {
      return "AWAY";
    }
    return coop?.offer?.by === "partner" ? "OFFER!" : coop?.isPartnerReady ? "READY" : "BUSY";
  }

  private getSwitchArea(index: number) {
    const { width } = SWITCH;
    return { ...SWITCH, x: this.places[this.signs[index].building].x - width / 2 };
  }

  private drawSwitches(): void {
    this.signs.forEach((entry, index) => {
      const { x, y, width, height } = this.getSwitchArea(index);
      const isOn = entry.id === "friend" ? this.getFriendState() !== "BUSY" : this.isOn(entry);
      const isSelected = this.cursor === this.places.length + index;
      this.panel(x, y, width, height, isOn ? 0x2c8850 : 0x505468, isSelected ? 0xf8d858 : 0x181828);
      this.text(x + 4, y + 1.5, entry.name, 48, TextStyle.MESSAGE);
      const state = entry.id === "friend" ? this.getFriendState() : isOn ? "ON" : "OFF";
      this.text(x + width - 4, y + 1.5, state, 48, TextStyle.MESSAGE)
        .setOrigin(1, 0)
        .setAlpha(isOn ? 1 : 0.7);
    });
  }

  /** Where the player is, above the way out. */
  private drawTownSign(): void {
    const { y, height } = SWITCH;
    this.panel(240, y, 78, height, 0x785030, 0x382010);
    this.text(279, y + height / 2, getTownName(this.session), 54, TextStyle.MESSAGE).setOrigin(0.5);
  }

  /** A mark on the shop while it has something out of the ordinary that the player has not seen yet. */
  private drawShopNotice(): void {
    const { shop, session } = this;
    const isSeen = session.progress.seenShopNodeId === getTownId(session);
    if (isSeen || !(shop.isMall || shop.special || shop.evolutionItems.length > 0 || shop.powerItems.length > 0)) {
      return;
    }
    const { x, y, texture } = this.places.find(({ id }) => id === "mart")!;
    const { width, height } = globalScene.textures.getFrame(texture);
    const notice = this.add(globalScene.add.container(x + width / 2 - 5, y - height + 6));
    const bubble = globalScene.add.circle(0, 0, 7, 0xf83838).setStrokeStyle(1.5, 0xffffff);
    const mark = this.text(0, 0, "!", 84, TextStyle.MESSAGE).setOrigin(0.5);
    notice.add([bubble, mark]);
    globalScene.tweens.add({ targets: notice, scale: 1.2, duration: 400, yoyo: true, repeat: -1 });
  }

  /** The gym's sign tells which type it specialises in. */
  private drawGymType(): void {
    const next = peekNextPokelockeBattle(this.session)?.node;
    if (next?.kind === PokelockeNodeKind.GYM && next.type !== undefined) {
      this.image(279, 72, getLocalizedSpriteKey("types"), PokemonType[next.type].toLowerCase()).setScale(0.9);
    }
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
    this.text(56, 5, `Level cap ${session.currentLevelCap}`, 60);
    this.add(new JourneyStrip(152, 4, { maxWidth: 122 }).show(session));
    this.text(312, 5, formatPrice(globalScene.money), 60, TextStyle.MONEY_WINDOW).setOrigin(1, 0);
  }

  private drawDescription(): void {
    this.add(addWindow(88, 138, 230, 40));
    const place = this.places.at(this.cursor);
    if (!place) {
      const entry = this.signs[this.cursor - this.places.length];
      if (entry.id === "friend") {
        this.heading(96, 143, "Your friend");
        const hint = {
          "OFFER!": "They want to trade with you!",
          AWAY: "They are not here right now, so you look after their team.",
          READY: "They are ready to head out. You can still trade Pokemon and send money.",
          BUSY: "They are busy with their team. You can trade Pokemon and send money.",
        }[this.getFriendState()];
        this.text(96, 156, hint, 54).setWordWrapWidth(1290);
        return;
      }
      const isOn = this.isOn(entry);
      this.heading(96, 143, `${entry.name} is ${isOn ? "on" : "off"}`);
      const hint = isOn
        ? `Towns ${entry.effect} as soon as you enter. Click to turn it off.`
        : `Turn it on to ${entry.effect} now, and whenever you enter a town.`;
      this.text(96, 156, hint, 54).setWordWrapWidth(1290);
      return;
    }
    this.heading(96, 143, place.name);
    this.text(96, 156, this.describe(place.id), 54).setWordWrapWidth(1290);
  }

  private describe(place: Place["id"]): string {
    const { session } = this;
    const party = globalScene.getPlayerParty();
    switch (place) {
      case "center": {
        const hurt = party.filter(pokemon => pokemon.hp < pokemon.getMaxHp()).length;
        return hurt > 0 ? `Heal your party. ${hurt} of them could use it.` : "Your party is in perfect shape.";
      }
      case "mart":
        return describeShop(this.shop);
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
        const next = peekNextPokelockeBattle(session)?.node;
        const report = next && next.id === challenge?.id ? ` ${describeOpposition(next)}` : "";
        const friend = session.coop?.isPartnerReady ? " Your friend is ready!" : "";
        return `Up ahead: ${challenge?.label ?? "the unknown"}${types && ` (${types})`}.${report}${friend}`;
      }
    }
  }

  protected press(button: Button): boolean {
    const isTopRow = this.cursor < TOP_ROW;
    const switchIndex = this.cursor - this.places.length;
    if (switchIndex >= 0) {
      return this.pressOnSwitch(button, switchIndex);
    }
    switch (button) {
      case Button.ACTION:
        this.finish(this.places[this.cursor].id);
        return true;
      case Button.LEFT:
        return this.moveTo((this.cursor + this.places.length - 1) % this.places.length);
      case Button.RIGHT:
        return this.moveTo((this.cursor + 1) % this.places.length);
      case Button.DOWN:
        return isTopRow && this.moveTo(this.cursor === 0 ? TOP_ROW : TOP_ROW + 1);
      case Button.UP:
        return isTopRow ? this.moveToSwitchAbove() : this.moveTo(this.cursor - TOP_ROW);
      default:
        return false;
    }
  }

  private pressOnSwitch(button: Button, index: number): boolean {
    switch (button) {
      case Button.ACTION:
        this.finish(this.signs[index].id);
        return true;
      case Button.LEFT:
      case Button.RIGHT:
        return this.moveTo(this.places.length + ((index + 1) % this.signs.length));
      case Button.DOWN:
        return this.moveTo(this.signs[index].building);
      default:
        return false;
    }
  }

  private moveToSwitchAbove(): boolean {
    const index = this.signs.findIndex(({ building }) => building === this.cursor);
    return index >= 0 && this.moveTo(this.places.length + index);
  }

  private moveTo(cursor: number): boolean {
    this.cursor = cursor;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const switches = this.signs.map((_, index) => ({
      ...this.getSwitchArea(index),
      selected: this.cursor === this.places.length + index,
      select: () => this.moveTo(this.places.length + index),
    }));
    const places = this.places.map((place, index) => {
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
    return [...switches, ...places];
  }
}
