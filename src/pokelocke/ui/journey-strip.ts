/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { countStopsAhead, getJourney, STOP_KINDS } from "#pokelocke/run/journey";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** The strip shows the last stop, where the player is, and everything up to the next town. */
const STOPS_BEHIND = 1;
const SPACING = 10;
/** Whole pixels at the resolution that the game is drawn in */
const SIGN_SCALE = 2 / 3;
const STOP_Y = 7.5;
/** After a longer jump than this, such as loading another save, the strip does not slide. */
const MAX_SLIDE = 3;

interface StripOptions {
  /** Which side of the strip stays in place, whatever its length. */
  align?: "left" | "right";
  /** On long roads, the signs move closer together to fit into this. */
  maxWidth?: number;
}

/** What the player saw last, so that the next strip can slide on from there. */
let lastSeen: { runId: string; position: number } | null = null;

/** The road through the run: a sign for every town and battle, sliding by under an arrow that marks the player. */
export class JourneyStrip extends Phaser.GameObjects.Container {
  public static readonly HEIGHT = 12;
  private readonly road: Phaser.GameObjects.Container;
  private slide: Phaser.Tweens.Tween | null = null;
  private readonly align: "left" | "right";
  private readonly maxWidth: number;

  constructor(x: number, y: number, { align = "left", maxWidth = 150 }: StripOptions = {}) {
    super(globalScene, x, y);
    this.align = align;
    this.maxWidth = maxWidth;
    this.road = globalScene.add.container(0, 0);
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.slide?.stop();
      this.road.destroy();
    });
  }

  /** Show where the player is now, sliding there from the last place that was shown. */
  public show(session: PokelockeSessionData): this {
    const { stops, current } = getJourney(session);
    const ahead = countStopsAhead(stops, current);
    const { runId } = session;
    const isNear = lastSeen?.runId === runId && Math.abs(lastSeen.position - current) <= MAX_SLIDE;
    const start = isNear ? lastSeen!.position : current;
    const first = Math.max(Math.floor(Math.min(start, current)) - STOPS_BEHIND, 0);
    const last = Math.ceil(Math.max(start, current)) + ahead;

    const count = STOPS_BEHIND + 1 + ahead;
    const spacing = Math.min(SPACING, (this.maxWidth - 2) / count);
    const width = count * spacing + 2;
    const left = this.align === "right" ? -width : 0;
    /** @param offset - How many stops ahead of the player */
    const getStopX = (offset: number) => left + 1 + (STOPS_BEHIND + offset + 0.5) * spacing;

    this.slide?.stop();
    this.road.removeAll(true);
    this.remove(this.road);
    this.removeAll(true);
    this.add([
      globalScene.add.rectangle(left, 0, width, JourneyStrip.HEIGHT, 0x181828, 0.7).setOrigin(0),
      globalScene.add.rectangle(left + 3, STOP_Y, width - 6, 0.67, 0x8890a8).setOrigin(0, 0.5),
      this.road,
      globalScene.add.image(getStopX(0), 2.5, "pokelocke_stops", STOP_KINDS.length).setScale(SIGN_SCALE),
    ]);
    const signs = stops.slice(first, last + 1).map((kind, offset) => {
      const image = globalScene.add.image(0, STOP_Y, "pokelocke_stops", STOP_KINDS.indexOf(kind)).setScale(SIGN_SCALE);
      this.road.add(image);
      return { image, index: first + offset };
    });

    const moveTo = (position: number) => {
      lastSeen = { runId, position };
      for (const { image, index } of signs) {
        const offset = index - position;
        // Signs appear and vanish at the ends while the road slides by.
        const beyond = Math.max(-STOPS_BEHIND - offset, offset - ahead, 0);
        const isBehind = offset < -0.5;
        image
          .setX(getStopX(offset))
          .setAlpha(Math.max(1 - 2 * beyond, 0) * (isBehind ? 0.6 : 1))
          .setTint(isBehind ? 0x808090 : 0xffffff);
      }
    };
    moveTo(start);
    if (start !== current) {
      const state = { position: start };
      this.slide = globalScene.tweens.add({
        targets: state,
        position: current,
        duration: 700,
        delay: 250,
        ease: "Sine.easeInOut",
        onUpdate: () => moveTo(state.position),
        onComplete: () => moveTo(current),
      });
    }
    return this;
  }
}
