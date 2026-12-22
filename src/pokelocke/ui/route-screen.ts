/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { PokemonType } from "#enums/pokemon-type";
import { TextStyle } from "#enums/text-style";
import { Arena } from "#field/arena";
import { getWildTypeOdds, type TypeOdds } from "#pokelocke/content/wild-odds";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getNextChallenge, getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { JourneyStrip } from "#pokelocke/ui/journey-strip";
import { getTypeName } from "#pokelocke/ui/menu";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getBiomeName, getLocalizedSpriteKey } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";

interface Point {
  x: number;
  y: number;
}

/** Where each biome is on the map. The landmarks are drawn there by `region_map` in `generate_art.py`. */
export const MAP_SPOTS: Partial<Record<BiomeId, Point>> = {
  [BiomeId.SNOWY_FOREST]: { x: 40, y: 48 },
  [BiomeId.ICE_CAVE]: { x: 76, y: 40 },
  [BiomeId.MOUNTAIN]: { x: 112, y: 50 },
  [BiomeId.CAVE]: { x: 146, y: 42 },
  [BiomeId.RUINS]: { x: 182, y: 50 },
  [BiomeId.GRAVEYARD]: { x: 216, y: 42 },
  [BiomeId.ABYSS]: { x: 250, y: 51 },
  [BiomeId.WASTELAND]: { x: 284, y: 43 },
  [BiomeId.FOREST]: { x: 32, y: 78 },
  [BiomeId.LAKE]: { x: 65, y: 71 },
  [BiomeId.GRASS]: { x: 98, y: 81 },
  [BiomeId.PLAINS]: { x: 131, y: 73 },
  [BiomeId.TALL_GRASS]: { x: 164, y: 82 },
  [BiomeId.CONSTRUCTION_SITE]: { x: 197, y: 74 },
  [BiomeId.FACTORY]: { x: 229, y: 83 },
  [BiomeId.POWER_PLANT]: { x: 260, y: 75 },
  [BiomeId.VOLCANO]: { x: 291, y: 78 },
  [BiomeId.JUNGLE]: { x: 34, y: 109 },
  [BiomeId.SWAMP]: { x: 66, y: 102 },
  [BiomeId.MEADOW]: { x: 98, y: 112 },
  [BiomeId.FAIRY_CAVE]: { x: 131, y: 104 },
  [BiomeId.BEACH]: { x: 163, y: 113 },
  [BiomeId.SEA]: { x: 197, y: 122 },
  [BiomeId.BADLANDS]: { x: 231, y: 111 },
  [BiomeId.DESERT]: { x: 262, y: 105 },
  [BiomeId.SEABED]: { x: 294, y: 122 },
};

const PIN = { width: 17, height: 22 };
const TAG_HEIGHT = 10;
const ODDS_PER_ROW = 9;
const ODDS_WIDTH = 33.5;
/** Pins float above their landmark, but stay clear of the title bar. */
const PIN_LIFT = 10;
const HIGHEST_PIN = 41;

interface Place extends Point {
  biome: BiomeId;
  name: string;
  /** Where the tip of its pin is. */
  pinY: number;
  /** Top-left corner and width of its name tag. */
  tag: Point & { width: number };
}

/** The chances for the wild Pokemon of a route, as it will be when the player gets there. */
function getOdds(session: PokelockeSessionData, node: PokelockeNodePlan, biome: BiomeId): TypeOdds[] {
  const battle = getPokelockeBattleSequence(session.generatedPlan).find(({ node: { id } }) => id === node.id)!;
  const level = battle.step.wildLevel ?? 5;
  let odds: TypeOdds[] = [];
  // Whether something has evolved by now is partly random, so it is tried out without touching the battle's own luck.
  globalScene.executeWithSeedOffset(() => {
    odds = getWildTypeOdds(biome, new Arena(biome).getTimeOfDay(battle.waveIndex), {
      owned: session.caughtFamilies,
      evolve: id => getPokemonSpecies(id).getWildSpeciesForLevel(level, true, false, globalScene.gameMode),
    });
  }, battle.waveIndex);
  return odds;
}

/** The region map: each place the next route can lead to has a pin to click on. */
export class RouteScreen extends PokelockeScreen<BiomeId> {
  private cursor = 0;
  private readonly places: readonly Place[];
  /** What can be caught at each of the places. */
  private readonly odds: readonly TypeOdds[][];

  constructor(
    private readonly session: PokelockeSessionData,
    private readonly node: PokelockeNodePlan,
  ) {
    super("route");
    this.root.add(globalScene.add.image(0, 0, "pokelocke_map").setOrigin(0));
    this.places = placeTags(node.biomeChoices ?? []);
    this.odds = this.places.map(({ biome }) => getOdds(session, node, biome));
  }

  protected draw(): void {
    this.panel(0, 0, 320, 17, 0x283850, 0x181828);
    this.text(8, 3, `${this.node.label}: where to?`, 66, TextStyle.SUMMARY_GOLD);
    this.add(new JourneyStrip(86, 1, 140).show(this.session));
    const challenge = getNextChallenge(this.session);
    if (challenge) {
      const type = challenge.type === undefined ? "" : ` (${getTypeName(challenge.type)})`;
      this.text(312, 4, `Up ahead: ${challenge.label}${type}`, 54).setOrigin(1, 0);
    }

    this.drawWhereabouts();
    this.places.forEach((place, index) => this.drawPlace(place, index === this.cursor));

    const { name } = this.places[this.cursor];
    this.add(addWindow(2, 139, 316, 39));
    this.text(10, 144, name, 66, TextStyle.SUMMARY_GOLD);
    this.text(310, 145, "One catch here. Chance of each type:", 50).setOrigin(1, 0);
    this.drawOdds(this.odds[this.cursor]);
  }

  private drawOdds(odds: readonly TypeOdds[]): void {
    odds.slice(0, ODDS_PER_ROW * 2).forEach(({ type, chance }, index) => {
      const x = 10 + (index % ODDS_PER_ROW) * ODDS_WIDTH;
      const y = 156 + Math.floor(index / ODDS_PER_ROW) * 10;
      this.image(x, y, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase()).setOrigin(0).setScale(0.55);
      const percent = Math.round(chance * 100);
      this.text(x + 19, y, percent < 1 ? "<1%" : `${percent}%`, 48);
    });
  }

  private drawPlace({ x, pinY, name, tag }: Place, isSelected: boolean): void {
    const pin = this.image(x, pinY, "pokelocke_pin").setOrigin(0.5, 1);
    if (isSelected) {
      pin.setScale(1.25);
      globalScene.tweens.add({ targets: pin, y: pinY - 4, duration: 260, yoyo: true, repeat: -1 });
    }
    this.panel(tag.x, tag.y, tag.width, TAG_HEIGHT, isSelected ? 0xf8d858 : 0xf8f8f0, isSelected ? 0xc03030 : 0x303048);
    this.text(tag.x + tag.width / 2, tag.y + TAG_HEIGHT / 2, name, 48, TextStyle.WINDOW_ALT)
      .setOrigin(0.5)
      .setColor("#303040")
      .setShadowColor(isSelected ? "#d0a838" : "#d0d8c8");
  }

  /** The first party member stands at the last route the player took. */
  private drawWhereabouts(): void {
    const biome = this.session.generatedPlan.nodes.findLast(node => node.selectedBiome !== undefined)?.selectedBiome;
    const spot = biome === undefined ? undefined : MAP_SPOTS[biome];
    const lead = globalScene.getPlayerParty().at(0);
    if (!spot || !lead || this.places.some(place => place.biome === biome)) {
      return;
    }
    const { formIndex, shiny, variant } = lead;
    const icon = addSpeciesIcon(spot.x, spot.y - 6, lead.species.speciesId, {
      female: lead.gender === 1,
      formIndex,
      shiny,
      variant,
    });
    this.add(icon.setScale(0.7));
  }

  protected press(button: Button): boolean {
    const { length } = this.places;
    switch (button) {
      case Button.ACTION:
        this.finish(this.places[this.cursor].biome);
        return true;
      case Button.LEFT:
      case Button.UP:
        return this.moveTo((this.cursor + length - 1) % length);
      case Button.RIGHT:
      case Button.DOWN:
        return this.moveTo((this.cursor + 1) % length);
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
    const getState = (index: number) => ({ selected: this.cursor === index, select: () => this.moveTo(index) });
    const tags = this.places.map(({ tag }, index) => ({ ...tag, height: TAG_HEIGHT, ...getState(index) }));
    const pins = this.places.map(({ x, y, pinY }, index) => ({
      x: x - PIN.width / 2 - 2,
      y: pinY - PIN.height - 2,
      width: PIN.width + 4,
      height: y + 3 - (pinY - PIN.height - 2),
      ...getState(index),
    }));
    return [...tags, ...pins];
  }
}

type Box = Point & { width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Lay out the places from left to right, with name tags that cover neither each other nor another pin. */
export function placeTags(biomes: readonly BiomeId[]): Place[] {
  const spots = biomes
    .map(biome => ({ biome, name: getBiomeName(biome), ...(MAP_SPOTS[biome] ?? { x: 160, y: 78 }) }))
    .sort((a, b) => a.x - b.x)
    .map(spot => ({ ...spot, pinY: Math.max(spot.y - PIN_LIFT, HIGHEST_PIN) }));
  const taken: Box[] = spots.map(({ x, pinY }) => ({
    x: x - PIN.width / 2,
    y: pinY - PIN.height,
    width: PIN.width,
    height: PIN.height,
  }));
  return spots.map(spot => {
    const width = spot.name.length * 4 + 8;
    const x = Math.min(Math.max(spot.x - width / 2, 3), 317 - width);
    const beside = spot.x + PIN.width / 2 + 2;
    const candidates: Point[] = [
      { x, y: spot.y + 3 },
      { x, y: spot.pinY - PIN.height - TAG_HEIGHT - 5 },
      { x: beside, y: spot.pinY - 16 },
      { x: spot.x - PIN.width / 2 - 2 - width, y: spot.pinY - 16 },
      { x, y: spot.y + 14 },
      // In a crowd, it slides aside.
      ...[3, 14, 25].flatMap(drop =>
        [0, -10, 10, -20, 20, -30, 30, -40, 40].map(shift => ({ x: x + shift, y: spot.y + drop })),
      ),
    ].filter(tag => tag.x >= 2 && tag.x + width <= 318 && tag.y >= 18 && tag.y + TAG_HEIGHT <= 138);
    const isFree = (tag: Point) =>
      !taken.some(box => overlaps({ x: tag.x - 1, y: tag.y - 1, width: width + 2, height: TAG_HEIGHT + 2 }, box));
    const tag = candidates.find(isFree) ?? candidates[0];
    taken.push({ ...tag, width, height: TAG_HEIGHT });
    return { ...spot, tag: { ...tag, width } };
  });
}
