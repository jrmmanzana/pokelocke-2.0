import { defaultStarterSpecies } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerType } from "#enums/trainer-type";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getRivalCheer, getRivalParting, meetRival } from "#pokelocke/encounters/rival";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import {
  createPlannedEnemy,
  createPlannedTrainer,
  getPlannedSpecies,
  hasCompetitiveSet,
} from "#pokelocke/run/battle-setup";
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

  it("comes right at the start, between gyms 3 and 4, and right before the last town", () => {
    for (const seed of SEEDS) {
      const { nodes } = createInitialPokelockeSessionData(seed).generatedPlan;
      const rivals = getRivals(seed);
      expect(rivals.map(({ endsNode }) => endsNode)).toEqual([true, true, true]);
      expect(rivals[0].waveIndex).toBe(1);
      const next = rivals.map(({ node }) => nodes[nodes.findIndex(({ id }) => id === node.id) + 1]);
      expect(next.map(({ id }) => id)).toEqual(["route-1", "gym-4", "elite-four"]);
      expect(next.map(({ townBefore }) => townBefore)).toEqual([true, true, true]);
    }
  });

  it("keeps the starter as its ace, and replaces some of the others", () => {
    for (const seed of SEEDS) {
      const rivals = getRivals(seed).map(({ step }) => step.opponent!);
      const teams = rivals.map(({ team }) => team.map(({ speciesId }) => speciesId));
      expect(teams.map(({ length }) => length)).toEqual([1, 4, 6]);
      expect(new Set(teams.map(team => team.at(-1))).size).toBe(1);
      expect(teams[2].filter(speciesId => teams[1].includes(speciesId))).toHaveLength(3);
      expect(new Set(teams[2]).size).toBe(6);
      expect(new Set(rivals.map(({ female }) => female)).size).toBe(1);
    }
  });

  it("is a beginner first, and fights like a boss later", () => {
    for (const seed of SEEDS) {
      const [first, second, third] = getRivals(seed).map(({ step }) => step.opponent!);
      expect(first).toMatchObject({ threatBand: "moderate", isBeginner: true });
      expect(first.playstyle).toBeUndefined();
      expect(first.team[0].level).toBeLessThan(5);
      expect(first.team[0].heldItemId).toBeUndefined();
      expect([second.threatBand, third.threatBand]).toEqual(["boss", "boss"]);
      expect(second.playstyle).toBeDefined();
      expect(third.playstyle).toBe(second.playstyle);
    }
  });

  it("only uses one basic attack in the first battle", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    game.scene.gameMode.isNuzlockeRoguelite = true;
    for (const speciesId of defaultStarterSpecies) {
      game.scene.pokelocke = createInitialPokelockeSessionData("alpha");
      const [battle] = getPokelockeBattleSequence(game.scene.pokelocke.generatedPlan);
      battle.step.opponent!.team[0].speciesId = speciesId;
      const { moveset } = createPlannedEnemy(battle, 0);
      expect(moveset, SpeciesId[speciesId]).toHaveLength(1);
      const move = moveset[0].getMove();
      expect(move.type, SpeciesId[speciesId]).toBe(PokemonType.NORMAL);
      expect(move.power, SpeciesId[speciesId]).toBeGreaterThan(0);
      expect(move.power, SpeciesId[speciesId]).toBeLessThanOrEqual(40);
    }
  });

  it("has a real set for the ace, and for everyone in the end", () => {
    const sets = getRivals("alpha").map(battle =>
      battle.step.opponent!.team.map((_, index) => hasCompetitiveSet(battle, index)).filter(Boolean),
    );
    expect(sets.map(({ length }) => length)).toEqual([0, 1, 6]);
  });

  it("calls the ace by the name that it has in the battle", async () => {
    const game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    game.scene.gameMode.isNuzlockeRoguelite = true;
    for (const seed of SEEDS) {
      game.scene.pokelocke = createInitialPokelockeSessionData(seed);
      for (const battle of getRivals(seed)) {
        const ace = battle.step.opponent!.team.length - 1;
        expect(getPlannedSpecies(battle, ace).name).toBe(createPlannedEnemy(battle, ace).species.name);
      }
    }
  });

  it("cheers after winning the first battle only", () => {
    new GameManager(phaserGame).scene.pokelocke = createInitialPokelockeSessionData("alpha");
    globalScene.pokelocke!.caughtFamilies.push(SpeciesId.BULBASAUR);
    const [first, second, last] = getRivals("alpha").map(getRivalCheer);
    expect(first).toMatch(/^(Finn|Ivy): .+/);
    expect([second, last]).toEqual([null, null]);
  });

  it("gives an item, except in the first battle", () => {
    const session = createInitialPokelockeSessionData("alpha");
    const finds = getPokelockeBattleSequence(session.generatedPlan)
      .filter(({ step }) => step.isRival)
      .map(battle => getPokelockeItemDefinition(getBattleFinds(session, battle)[0].itemId)?.category);
    expect(finds.map(category => category === "heldItem")).toEqual([false, true, true]);
  });

  it("heals the party first, and has no lines from classic mode", async () => {
    const game = new GameManager(phaserGame);
    const screen = { talk: vi.fn(), healTeam: vi.fn(), close: vi.fn() };
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen as unknown as EncounterScreen);
    await game.classicMode.startBattle(SpeciesId.BULBASAUR);
    game.scene.gameMode.isNuzlockeRoguelite = true;
    game.scene.pokelocke = createInitialPokelockeSessionData("alpha");
    game.scene.pokelocke.caughtFamilies.push(SpeciesId.BULBASAUR);
    for (const battle of getRivals("alpha")) {
      const { step } = battle;
      await meetRival(battle);
      const trainer = createPlannedTrainer(step.opponent!);
      const [name, sprite] = vi.mocked(EncounterScreen.open).mock.lastCall!;
      expect(["Finn", "Ivy"]).toContain(name);
      expect(sprite).toBe(name === "Ivy" ? "rival_f" : "rival_m");
      expect(trainer.getName(TrainerSlot.NONE)).toBe(name);
      expect(getRivalParting(battle)).toMatch(new RegExp(`^${name}: .+`));
      expect([trainer.getEncounterMessages(), trainer.getVictoryMessages()]).toEqual([[], []]);
      expect(TrainerType[step.opponent!.trainerType]).toMatch(/^RIVAL/);
    }
    expect(screen.healTeam).toHaveBeenCalledTimes(2);
  });
});
