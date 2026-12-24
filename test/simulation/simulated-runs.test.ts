/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BattleScene } from "#app/battle-scene";
import { GameManager } from "#test/framework/game-manager";
import { type FightResult, SimulatedRun } from "#test/simulation/simulated-run";
import fs from "node:fs";
import path from "node:path";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Not a regular test: it plays whole runs to measure how hard they are, and only when asked to.
 * `POKELOCKE_SIM` lists the seeds, and `POKELOCKE_SIM_OUT` is the file that gets one line of JSON per battle.
 * With `POKELOCKE_SIM_MERCY`, nobody stays down and the run always goes on to the end.
 * @see docs/pokelocke/simulated-runs.md
 */
const seeds = (process.env.POKELOCKE_SIM ?? "").split(",").filter(Boolean);
const output = process.env.POKELOCKE_SIM_OUT ?? "temp/simulated-runs.jsonl";
const maxBattles = Number(process.env.POKELOCKE_SIM_BATTLES ?? Number.POSITIVE_INFINITY);

// The test framework makes every roll a maximum one, which would make every attack a critical hit.
const { randBattleSeedInt } = BattleScene.prototype;

describe.skipIf(seeds.length === 0)("Simulated Pokelocke runs", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  it.each(seeds)("plays seed %s", { timeout: 3_600_000 }, async seed => {
    const game = new GameManager(phaserGame);
    BattleScene.prototype.randBattleSeedInt = randBattleSeedInt;
    fs.mkdirSync(path.dirname(output), { recursive: true });
    const results: FightResult[] = [];
    const { log } = console;
    if (!process.env.POKELOCKE_SIM_VERBOSE) {
      console.log = () => {};
    }
    try {
      await new SimulatedRun(game.scene, seed, !!process.env.POKELOCKE_SIM_MERCY).play(result => {
        results.push(result);
        fs.appendFileSync(output, `${JSON.stringify(result)}\n`);
      }, maxBattles);
    } finally {
      console.log = log;
    }
    expect(results.length).toBeGreaterThan(0);
  });
});
