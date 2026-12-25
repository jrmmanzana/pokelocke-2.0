/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getGameMode } from "#app/game-mode";
import { FRAME_LIMIT } from "#constants/app-constants";
import { AbilityId } from "#enums/ability-id";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { clickMenuCog } from "#pokelocke/ui/menu-cog";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke menu cog", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    game.scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    game.scene.pokelocke = createInitialPokelockeSessionData("cog");
  });

  it("opens the menu, but only when it is the cog that was clicked", async () => {
    const { ui } = game.scene;
    expect(clickMenuCog(100, 100)).toBe(false);
    expect(ui.getMode()).toBe(UiMode.COMMAND);
    expect(clickMenuCog(5, 5)).toBe(true);
    await vi.waitFor(() => expect(ui.getMode()).toBe(UiMode.MENU));
    // It is out of the way while the menu is open.
    expect(clickMenuCog(5, 5)).toBe(false);
  });

  it("opens the menu as soon as it can if that is not possible right away", async () => {
    const { scene } = game;
    scene.disableMenu = true;
    scene.uiInputs.buttonMenu();
    expect(scene.ui.getMode()).toBe(UiMode.COMMAND);
    scene.disableMenu = false;
    // Asking again takes it back, so that nobody is surprised by it later.
    scene.uiInputs.buttonMenu();
    expect(scene.ui.getMode()).toBe(UiMode.COMMAND);
    scene.uiInputs.buttonMenu();
    await vi.waitFor(() => expect(scene.ui.getMode()).toBe(UiMode.MENU));
  });
});

describe("Frame limit", () => {
  it.each([
    [60, 60],
    [75, 75],
    [90, 90],
    [100, 100],
    [120, 60],
    [144, 72],
    [165, 82.5],
    [240, 80],
  ])("draws a screen of %i Hz at an even %i frames per second", (rate, expected) => {
    const frames: number[] = [];
    const loop = {
      lastTime: 0,
      time: 0,
      delta: 0,
      nextFpsUpdate: Number.POSITIVE_INFINITY,
      framesThisSecond: 0,
      frame: 0,
      _limitRate: 1000 / FRAME_LIMIT,
      callback: (time: number, delta: number) => frames.push(time) && expect(delta).toBeGreaterThan(0),
    };
    for (let index = 1; index <= rate * 10; index++) {
      // Browsers are off by a fraction of a millisecond.
      const time = (index * 1000) / rate + (index % 3) * 0.3;
      Phaser.Core.TimeStep.prototype["stepLimitFPS"].call(loop, time);
    }
    expect(frames.length / 10).toBeCloseTo(expected, 0);
    const gaps = frames.slice(1).map((time, index) => time - frames[index]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1.5);
  });
});
