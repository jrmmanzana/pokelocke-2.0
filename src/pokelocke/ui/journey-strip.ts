/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getJourney, STOP_KINDS } from "#pokelocke/run/journey";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** The strip shows the last stop, where the player is, and a few stops ahead. */
const STOPS_BEHIND = 1;
const STOPS_AHEAD = 4;
const SPACING = 10;
/** Whole pixels at the resolution that the game is drawn in */
const SIGN_SCALE = 2 / 3;
export const JOURNEY_STRIP_WIDTH = (STOPS_BEHIND + 1 + STOPS_AHEAD) * SPACING + 2;
export const JOURNEY_STRIP_HEIGHT = 12;
const STOP_Y = 7.5;
/** After a longer jump than this, such as loading another save, the strip does not slide. */
const MAX_SLIDE = 3;

/** @param offset - How many stops ahead of the player */
function getStopX(offset: number): number {
  return 1 + (STOPS_BEHIND + offset + 0.5) * SPACING;
}

/** What the player saw last, so that the next strip can slide on from there. */
let lastSeen: { runId: string; position: number } | null = null;

/** The road through the run: a sign for every town and battle, sliding by under an arrow that marks the player. */
export class JourneyStrip extends Phaser.GameObjects.Container {
  private readonly road: Phaser.GameObjects.Container;
  private slide: Phaser.Tweens.Tween | null = null;

  constructor(x: number, y: number) {
    super(globalScene, x, y);
    this.road = globalScene.add.container(0, 0);
    const arrow = globalScene.add.image(getStopX(0), 2.5, "pokelocke_stops", STOP_KINDS.length).setScale(SIGN_SCALE);
    this.add([
      globalScene.add.rectangle(0, 0, JOURNEY_STRIP_WIDTH, JOURNEY_STRIP_HEIGHT, 0x181828, 0.7).setOrigin(0),
      globalScene.add.rectangle(3, STOP_Y, JOURNEY_STRIP_WIDTH - 6, 0.67, 0x8890a8).setOrigin(0, 0.5),
      this.road,
      arrow,
    ]);
    this.once(Phaser.GameObjects.Events.DESTROY, () => this.slide?.stop());
  }

  /** Show where the player is now, sliding there from the last place that was shown. */
  public show(session: PokelockeSessionData): this {
    const { stops, current } = getJourney(session);
    const { runId } = session;
    const isNear = lastSeen?.runId === runId && Math.abs(lastSeen.position - current) <= MAX_SLIDE;
    const start = isNear ? lastSeen!.position : current;
    const first = Math.max(Math.floor(Math.min(start, current)) - STOPS_BEHIND, 0);
    const last = Math.ceil(Math.max(start, current)) + STOPS_AHEAD;

    this.slide?.stop();
    this.road.removeAll(true);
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
        const beyond = Math.max(-STOPS_BEHIND - offset, offset - STOPS_AHEAD, 0);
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
