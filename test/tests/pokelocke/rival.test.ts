import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getRivalParting, meetRival } from "#pokelocke/encounters/rival";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { createPlannedTrainer, hasCompetitiveSet } from "#pokelocke/run/battle-setup";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const SEEDS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"];
const getRivals = (seed: string) =>
  getPokelockeBattleSequence(createInitialPokelockeSessionData(seed).generatedPlan).filter(({ step }) => step.isRival);

describe("Pokelocke rival", () => {
  let phaserGame: Phaser.Game;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("comes last before gym 2, before gym 6 and before the League", () => {
    for (const seed of SEEDS) {
      const { nodes } = createInitialPokelockeSessionData(seed).generatedPlan;
      const rivals = getRivals(seed);
      expect(rivals.map(({ endsNode }) => endsNode)).toEqual([true, true, true]);
      expect(rivals.map(({ node }) => nodes[nodes.indexOf(nodes.find(({ id }) => id === node.id)!) + 1].id)).toEqual([
        "gym-2",
        "gym-6",
        "elite-four",
      ]);
    }
  });

  it("keeps the same team and playstyle, and fights like a boss", () => {
    for (const seed of SEEDS) {
      const [first, second, third] = getRivals(seed).map(({ step }) => step.opponent!);
      const getSpecies = ({ team }: typeof first) => team.map(({ speciesId }) => speciesId);
      expect([first, second, third].map(({ team }) => team.length)).toEqual([3, 5, 6]);
      expect(getSpecies(second)).toEqual(expect.arrayContaining(getSpecies(first)));
      expect(getSpecies(third)).toEqual(expect.arrayContaining(getSpecies(second)));
      expect(new Set([first, second, third].map(({ team }) => team.at(-1)!.speciesId)).size).toBe(1);
      expect(new Set([first, second, third].map(({ playstyle }) => playstyle)).size).toBe(1);
      expect(new Set([first, second, third].map(({ female }) => female)).size).toBe(1);
      expect([first, second, third].every(({ threatBand, playstyle }) => threatBand === "boss" && playstyle)).toBe(
        true,
      );
    }
  });

  it("has a real set for the ace, and for everyone in the end", () => {
    const sets = getRivals("alpha").map(battle =>
      battle.step.opponent!.team.map((_, index) => hasCompetitiveSet(battle, index)).filter(Boolean),
    );
    expect(sets.map(({ length }) => length)).toEqual([1, 1, 6]);
  });

  it("gives an item every time", () => {
    const session = createInitialPokelockeSessionData("alpha");
    for (const battle of getPokelockeBattleSequence(session.generatedPlan).filter(({ step }) => step.isRival)) {
      expect(getPokelockeItemDefinition(getBattleFinds(session, battle)[0].itemId)?.category).toBe("heldItem");
    }
  });

  it("heals the party first, and has no lines from classic mode", async () => {
    const game = new GameManager(phaserGame);
    const screen = { talk: vi.fn(), healTeam: vi.fn(), close: vi.fn() };
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen as unknown as EncounterScreen);
    await game.classicMode.startBattle(1);
    game.scene.gameMode.isNuzlockeRoguelite = true;
    for (const { step } of getRivals("alpha")) {
      await meetRival(step);
      const trainer = createPlannedTrainer(step.opponent!);
      const [name, sprite] = vi.mocked(EncounterScreen.open).mock.lastCall!;
      expect(["Finn", "Ivy"]).toContain(name);
      expect(sprite).toBe(name === "Ivy" ? "rival_f" : "rival_m");
      expect(trainer.getName(TrainerSlot.NONE)).toBe(name);
      expect(getRivalParting(step)).toMatch(new RegExp(`^${name}: .+`));
      expect([trainer.getEncounterMessages(), trainer.getVictoryMessages()]).toEqual([[], []]);
      expect(TrainerType[step.opponent!.trainerType]).toMatch(/^RIVAL/);
    }
    expect(screen.healTeam).toHaveBeenCalledTimes(3);
  });
});
