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
import { getWildTypeOdds, type TypeOdds } from "#pokelocke/content/wild-odds";
import { getRegion, getRouteChoices, getWhereabouts } from "#pokelocke/run/region";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getNextChallenge, getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { JourneyStrip } from "#pokelocke/ui/journey-strip";
import { getTypeName } from "#pokelocke/ui/menu";
import { type PlaceSpot, RegionMap } from "#pokelocke/ui/region-map";
import { PokelockeScreen } from "#pokelocke/ui/screen";
import { TeamColumn } from "#pokelocke/ui/team-column";
import { addWindow } from "#ui/ui-theme";
import type { Hotspot } from "#ui/utils/hotspots";
import { getBiomeName, getLocalizedSpriteKey } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const TAG_HEIGHT = 10;
const ODDS_PER_ROW = 9;
const ODDS_WIDTH = 33.5;
/** The pin floats above the picture of a place, but stays clear of the title bar. */
const PIN_LIFT = 11;
const HIGHEST_PIN = 41;
/** Everything on the map stays between these. */
const MAP_LEFT = 32;
const MAP_RIGHT = 317;
const MAP_BOTTOM = 137;

const NEARBY = { line: 0xffffff, width: 1, glow: 0 };
const CHOSEN = { line: 0xf8d030, width: 2, glow: 0.28 };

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

/** The region map: the player can go to any place that touches the one where they are. */
export class RouteScreen extends PokelockeScreen<BiomeId> {
  private readonly map: RegionMap;
  private readonly whereabouts: BiomeId;
  /** Where the player can go, clockwise from the top. */
  private readonly choices: readonly BiomeId[];
  /** What the player is looking at, which can also be a place that is out of reach. */
  private cursor: BiomeId;
  /** What can be caught at each of the places that the player has looked at. */
  private readonly odds = new Map<BiomeId, TypeOdds[]>();
  /** Lights up the place under the cursor, below the pictures. */
  private readonly glow = globalScene.add.graphics();
  private readonly team = new TeamColumn(3, 34, true);

  constructor(
    private readonly session: PokelockeSessionData,
    private readonly node: PokelockeNodePlan,
  ) {
    super("route");
    this.map = new RegionMap(getRegion(session));
    this.whereabouts = getWhereabouts(session);
    const here = this.map.getSpot(this.whereabouts);
    const getAngle = (biome: BiomeId) => {
      const { x, y } = this.map.getSpot(biome);
      return (Math.atan2(y - here.y, x - here.x) + Math.PI * 2.5) % (Math.PI * 2);
    };
    this.choices = [...getRouteChoices(session)].sort((a, b) => getAngle(a) - getAngle(b));
    [this.cursor] = this.choices;

    const isInReach = (biome: BiomeId) => biome === this.whereabouts || this.choices.includes(biome);
    const outlines = globalScene.add.graphics();
    this.root.add([this.map.paintGround(isInReach), outlines, this.glow, ...this.map.createPictures(isInReach)]);
    this.choices.forEach(biome => this.map.highlight(outlines, biome, NEARBY));
    this.drawWhereabouts(here);
    this.team.sync(session.progress.nextBattleIndex);
    this.root.add(this.team);
  }

  private getOdds(biome: BiomeId): TypeOdds[] {
    const odds = this.odds.get(biome) ?? getOdds(this.session, this.node, biome);
    this.odds.set(biome, odds);
    return odds;
  }

  protected draw(): void {
    const { cursor } = this;
    const isChoice = this.choices.includes(cursor);
    this.glow.clear();
    if (isChoice) {
      this.map.highlight(this.glow, cursor, CHOSEN);
    }
    this.drawTag(this.map.getSpot(cursor), isChoice);

    this.panel(0, 0, 320, 17, 0x283850, 0x181828);
    this.text(8, 3, `${this.node.label}: where to?`, 66, TextStyle.SUMMARY_GOLD);
    this.add(new JourneyStrip(94, 2.5, { maxWidth: 126 }).show(this.session));
    const challenge = getNextChallenge(this.session);
    if (challenge) {
      const type = challenge.type === undefined ? "" : ` (${getTypeName(challenge.type)})`;
      this.text(312, 4, `Up ahead: ${challenge.label}${type}`, 54, TextStyle.MESSAGE).setOrigin(1, 0);
    }

    this.add(addWindow(2, 139, 316, 39));
    this.heading(10, 144, getBiomeName(cursor));
    this.text(310, 145, this.describe(cursor, isChoice), 50).setOrigin(1, 0);
    this.drawOdds(this.getOdds(cursor));
    // Folded out, it covers part of the map.
    this.root.bringToTop(this.team);
  }

  private describe(biome: BiomeId, isChoice: boolean): string {
    if (isChoice) {
      return "One catch here. Chance of each type:";
    }
    return biome === this.whereabouts
      ? "You are here. Time to move on!"
      : `Too far for now: ${this.map.getSteps(this.whereabouts, biome)} routes away.`;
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

  /** The name of a place, with a pin above it if the player can go there. */
  private drawTag({ biome, x, y }: PlaceSpot, isChoice: boolean): void {
    if (isChoice) {
      const pinY = Math.max(y - PIN_LIFT, HIGHEST_PIN);
      const pin = this.image(x, pinY, "pokelocke_pin").setOrigin(0.5, 1).setScale(1.1);
      globalScene.tweens.add({ targets: pin, y: pinY - 3, duration: 260, yoyo: true, repeat: -1 });
    }
    const name = getBiomeName(biome);
    const width = name.length * 4 + 8;
    const left = Phaser.Math.Clamp(x - width / 2, MAP_LEFT, MAP_RIGHT - width);
    const top = Math.min(y + 3, MAP_BOTTOM - TAG_HEIGHT);
    this.panel(left, top, width, TAG_HEIGHT, isChoice ? 0xf8d858 : 0xd8d8e0, isChoice ? 0xc03030 : 0x303048);
    this.text(left + width / 2, top + TAG_HEIGHT / 2, name, 48, TextStyle.WINDOW_ALT)
      .setOrigin(0.5)
      .setColor("#303040")
      .setShadowColor(isChoice ? "#d0a838" : "#b8b8c8");
  }

  /** The first party member stands where the player is now. */
  private drawWhereabouts({ x, y }: PlaceSpot): void {
    const lead = globalScene.getPlayerParty().at(0);
    if (!lead) {
      return;
    }
    const { formIndex, shiny, variant } = lead;
    const look = { female: lead.gender === 1, formIndex, shiny, variant };
    const icon = addSpeciesIcon(x, y - 7, lead.species.speciesId, look);
    this.root.add([globalScene.add.ellipse(x, y - 1, 18, 6, 0x000000, 0.3), icon.setScale(0.8)]);
  }

  protected press(button: Button): boolean {
    const { length } = this.choices;
    const index = this.choices.indexOf(this.cursor);
    switch (button) {
      case Button.ACTION:
        if (index < 0) {
          globalScene.ui.playError();
          return false;
        }
        this.finish(this.cursor);
        return true;
      case Button.LEFT:
      case Button.UP:
        return this.moveTo(this.choices[(Math.max(index, 0) + length - 1) % length]);
      case Button.RIGHT:
      case Button.DOWN:
        return this.moveTo(this.choices[(index + 1) % length]);
      default:
        return false;
    }
  }

  private moveTo(biome: BiomeId): boolean {
    this.cursor = biome;
    this.refresh();
    return true;
  }

  public getHotspots(): Hotspot[] {
    const places = this.map.spots.map(({ biome }) => ({
      ...this.map.area,
      contains: (x: number, y: number) => this.map.getPlaceAt(x, y) === biome,
      selected: this.cursor === biome,
      select: () => this.moveTo(biome),
    }));
    return [...places, this.team.getArrowHotspot()];
  }
}
