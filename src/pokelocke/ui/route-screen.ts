/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { PokemonType } from "#enums/pokemon-type";
import { TextStyle } from "#enums/text-style";
import { Arena } from "#field/arena";
import { MAP_SPOTS, type Point } from "#pokelocke/content/region-map";
import { getWildTypeOdds, type TypeOdds } from "#pokelocke/content/wild-odds";
import { getRoads, getRouteChoices, getWhereabouts } from "#pokelocke/run/roads";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getNextChallenge, getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { JourneyStrip } from "#pokelocke/ui/journey-strip";
import { getTypeName } from "#pokelocke/ui/menu";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { TeamColumn } from "#pokelocke/ui/team-column";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getBiomeName, getLocalizedSpriteKey } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const PIN = { width: 17, height: 22 };
const TAG_HEIGHT = 10;
const ODDS_PER_ROW = 9;
const ODDS_WIDTH = 33.5;
/** Pins float above their landmark, but stay clear of the title bar. */
const PIN_LIFT = 10;
const HIGHEST_PIN = 41;
/** The team is listed to the left of the map. */
const MAP_LEFT = 31;
const ROAD_DOT_SPACING = 5;
/** Roads start at the middle of a landmark rather than at its foot. */
const ROAD_LIFT = 4;

/** Ways to move a name tag, smallest first. */
const NUDGES: readonly Point[] = Array.from({ length: 21 * 25 }, (_, index) => ({
  x: ((index % 21) - 10) * 6,
  y: (Math.floor(index / 21) - 12) * 4,
})).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));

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

/** The region map: each place at the end of a road from here has a pin to click on. */
export class RouteScreen extends PokelockeScreen<BiomeId> {
  private cursor = 0;
  private readonly whereabouts: BiomeId | undefined;
  private readonly places: readonly Place[];
  /** What can be caught at each of the places. */
  private readonly odds: readonly TypeOdds[][];
  private readonly team = new TeamColumn(3, 34, true);

  constructor(
    private readonly session: PokelockeSessionData,
    private readonly node: PokelockeNodePlan,
  ) {
    super("route");
    this.root.add(globalScene.add.image(0, 0, "pokelocke_map").setOrigin(0));
    this.whereabouts = getWhereabouts(session);
    this.places = placeTags(getRouteChoices(session, node), this.whereabouts);
    this.drawRoads();
    this.team.sync(session.progress.nextBattleIndex);
    this.root.add(this.team);
    this.odds = this.places.map(({ biome }) => getOdds(session, node, biome));
  }

  protected draw(): void {
    this.panel(0, 0, 320, 17, 0x283850, 0x181828);
    this.text(8, 3, `${this.node.label}: where to?`, 66, TextStyle.SUMMARY_GOLD);
    this.add(new JourneyStrip(94, 2.5, { maxWidth: 126 }).show(this.session));
    const challenge = getNextChallenge(this.session);
    if (challenge) {
      const type = challenge.type === undefined ? "" : ` (${getTypeName(challenge.type)})`;
      this.text(312, 4, `Up ahead: ${challenge.label}${type}`, 54, TextStyle.MESSAGE).setOrigin(1, 0);
    }

    const place = this.places[this.cursor];
    if (this.hasRoads) {
      this.add(this.createRoad(MAP_SPOTS[this.whereabouts!]!, place, 0xf8d030, 2.5));
    }
    this.drawWhereabouts();
    this.places.forEach((other, index) => this.drawPlace(other, index === this.cursor));

    this.add(addWindow(2, 139, 316, 39));
    this.heading(10, 144, place.name);
    this.text(310, 145, "One catch here. Chance of each type:", 50).setOrigin(1, 0);
    this.drawOdds(this.odds[this.cursor]);
    // Folded out, it covers part of the map.
    this.root.bringToTop(this.team);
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

  private get hasRoads(): boolean {
    return !this.node.biomeChoices && this.whereabouts !== undefined;
  }

  /** Every open road, with the ones that start here standing out. */
  private drawRoads(): void {
    const { roadMap } = this.session.generatedPlan;
    if (!this.hasRoads || !roadMap) {
      return;
    }
    for (const road of getRoads(roadMap, this.session.badges)) {
      const isNear = road.includes(this.whereabouts!);
      const [from, to] = road.map(biome => MAP_SPOTS[biome]!);
      this.root.add(this.createRoad(from, to, isNear ? 0xffffff : 0xfff4d0, isNear ? 2 : 1).setAlpha(isNear ? 1 : 0.7));
    }
  }

  private createRoad(from: Point, to: Point, color: number, size: number): Phaser.GameObjects.Container {
    const road = globalScene.add.container(0, 0);
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const steps = Math.max(Math.round(length / ROAD_DOT_SPACING), 2);
    for (let i = 1; i < steps; i++) {
      const x = from.x + ((to.x - from.x) * i) / steps;
      const y = from.y - ROAD_LIFT + ((to.y - from.y) * i) / steps;
      if (size >= 2) {
        road.add(globalScene.add.rectangle(x, y, size + 1, size + 1, 0x303048));
      }
      road.add(globalScene.add.rectangle(x, y, size, size, color));
    }
    return road;
  }

  /** The first party member stands where the player is now. */
  private drawWhereabouts(): void {
    const biome = this.whereabouts;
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
    return [...tags, ...pins, this.team.getArrowHotspot()];
  }
}

type Box = Point & { width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Lay out the places from left to right, with name tags that cover neither each other nor another pin. */
export function placeTags(biomes: readonly BiomeId[], whereabouts?: BiomeId): Place[] {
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
  const standing = whereabouts === undefined ? undefined : MAP_SPOTS[whereabouts];
  if (standing) {
    taken.push({ x: standing.x - 9, y: standing.y - 14, width: 18, height: 16 });
  }
  return spots.map(spot => {
    const width = spot.name.length * 4 + 8;
    const x = Math.min(Math.max(spot.x - width / 2, MAP_LEFT), 317 - width);
    const beside = spot.x + PIN.width / 2 + 2;
    const candidates: Point[] = [
      { x, y: spot.y + 3 },
      { x, y: spot.pinY - PIN.height - TAG_HEIGHT - 5 },
      { x: beside, y: spot.pinY - 16 },
      { x: spot.x - PIN.width / 2 - 2 - width, y: spot.pinY - 16 },
      { x, y: spot.y + 14 },
      // In a crowd, it goes to the nearest spot that is free.
      ...NUDGES.map(nudge => ({ x: x + nudge.x, y: spot.y + 3 + nudge.y })),
    ].filter(tag => tag.x >= MAP_LEFT && tag.x + width <= 318 && tag.y >= 18 && tag.y + TAG_HEIGHT <= 138);
    const isFree = (tag: Point) =>
      !taken.some(box => overlaps({ x: tag.x - 1, y: tag.y - 1, width: width + 2, height: TAG_HEIGHT + 2 }, box));
    const tag = candidates.find(isFree) ?? candidates[0];
    taken.push({ ...tag, width, height: TAG_HEIGHT });
    return { ...spot, tag: { ...tag, width } };
  });
}
