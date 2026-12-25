/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { UiMode } from "#enums/ui-mode";
import { createWatchView } from "#pokelocke/pvp/battle-view";
import { AWAY_MS, isInPokelockeBattle, PvpHost } from "#pokelocke/pvp/host";
import {
  type BattleView,
  type HostMessage,
  PVP_VERSION,
  type PvpMessage,
  type RoomKind,
} from "#pokelocke/pvp/protocol";
import { ScreenCamera } from "#pokelocke/pvp/screen-camera";

/** Each of them sends a sign of life every few seconds, so there has to be an end somewhere. */
export const MAX_WATCHERS = 5;

/**
 * The room of a player who plays alone and lets others watch.
 * Nobody in it can do anything, and the run never waits for them.
 * Battles are acted out on their side. Everything else is shown in pictures.
 */
export class WatchHost extends PvpHost {
  public override readonly mode: RoomKind = "watch";
  /** When each of them was last heard of. */
  private readonly watchers = new Map<string, number>();
  private readonly camera = new ScreenCamera();

  public override get isPlaying(): boolean {
    return false;
  }

  public override get isGuestHere(): boolean {
    return this.countWatchers() > 0;
  }

  protected override get hasGuest(): boolean {
    return this.watchers.size > 0;
  }

  public countWatchers(): number {
    const now = Date.now();
    return [...this.watchers.values()].filter(heard => now - heard < AWAY_MS).length;
  }

  protected override send(message: HostMessage): void {
    this.link.send(message);
  }

  protected override receive(message: PvpMessage, from: string): void {
    if (message.t === "bye") {
      this.watchers.delete(from);
      this.gone.add(from);
      return;
    }
    if (message.t === "hello") {
      this.gone.delete(from);
    } else if (this.gone.has(from)) {
      return;
    }
    const now = Date.now();
    for (const [id, heard] of this.watchers) {
      if (now - heard >= AWAY_MS) {
        this.watchers.delete(id);
      }
    }
    const isNew = !this.watchers.has(from);
    if (isNew && this.watchers.size >= MAX_WATCHERS) {
      this.link.send({ t: "full" }, from);
      return;
    }
    this.watchers.set(from, now);
    if (isNew || message.t === "hello") {
      this.link.send({ t: "welcome", version: PVP_VERSION, mode: this.mode, session: this.session }, from);
      this.resend();
    }
  }

  protected override resend(): void {
    this.camera.forget();
    super.resend();
  }

  /** An evolution fills the whole screen, even if it happens during a battle. */
  protected override isBattleShown(): boolean {
    return isInPokelockeBattle() && globalScene.ui.getMode() !== UiMode.EVOLUTION_SCENE;
  }

  protected override createView(): BattleView {
    return createWatchView();
  }

  /** They are on the side of the player, so messages are right as they are. */
  protected override translate(text: string): string {
    return text;
  }

  protected override tickJobs(): void {
    if (this.isBattleShown()) {
      return;
    }
    void this.camera
      .take()
      .then(picture => {
        if (picture && !this.isBattleShown()) {
          this.send({ t: "picture", picture });
        }
      })
      .catch(error => console.warn("No picture for those who watch:", error));
  }

  public override beginTurn(): void {
    if (this.isGuestHere && this.isBattleShown()) {
      this.send({ t: "text", text: "Your friend is choosing what to do..." });
    }
  }

  public override async finishWork(): Promise<void> {
    // Nothing to wait for
  }
}
