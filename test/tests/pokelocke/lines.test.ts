import { globalScene } from "#app/global-scene";
import * as lines from "#pokelocke/encounters/lines";
import { fillIn, pickLine } from "#pokelocke/encounters/lines";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

/** Three lines of the message box, at worst. */
const MAX_LENGTH = 125;
const LONGEST_NAME = "Fletchinder";

function collect(value: unknown): string[] {
  if (typeof value === "string") {
    return [value];
  }
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(collect) : [];
}

describe("Pokelocke dialogue", () => {
  const all = collect(lines);

  beforeAll(() => {
    new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
  });

  it("fits the message box", () => {
    expect(all.length).toBeGreaterThan(190);
    const names = { S: LONGEST_NAME, R: LONGEST_NAME, T: "Electric", G: LONGEST_NAME };
    expect(all.filter(line => fillIn(line, names).length > MAX_LENGTH)).toEqual([]);
  });

  it("only has placeholders that get filled in, and nothing that the message box would act on", () => {
    expect(all.filter(line => /[$@{}]/.test(line.replace(/\{[SRTG]\}/g, "")))).toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("differs from one run to the next", () => {
    const said = Array.from({ length: 40 }, (_, index) => {
      globalScene.pokelocke = createInitialPokelockeSessionData(`run-${index}`);
      return pickLine("test", lines.RIVAL_WINS, { R: "Mudkip" });
    });
    expect(said.filter((line, index) => line === said[index - 1])).toEqual([]);
    expect(new Set(said).size).toBe(lines.RIVAL_WINS.length);
  });

  it("leaves out lines about somebody who is not there", () => {
    const picks = ["About {S}", "About {R}", "About nobody"];
    for (let index = 0; index < 20; index++) {
      globalScene.pokelocke = createInitialPokelockeSessionData(`run-${index}`);
      expect(pickLine("test", picks, { R: "Mudkip" })).not.toContain("{");
      expect(pickLine("nobody", picks)).toBe("About nobody");
    }
  });
});
