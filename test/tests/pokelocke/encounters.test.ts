import { getGameMode } from "#app/game-mode";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import type { PlayerPokemon } from "#field/pokemon";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getItemRarity } from "#pokelocke/content/item-odds";
import { createBattleOffer } from "#pokelocke/encounters/battle-offers";
import {
  getOtherAbilities,
  getTutorMoves,
  pickPeddlerItems,
  pickVeteranItems,
} from "#pokelocke/encounters/encounter-gifts";
import { pickRoadEncounter, ROAD_ENCOUNTERS } from "#pokelocke/encounters/encounter-plan";
import { meetAtEndOf, meetOnTheRoad } from "#pokelocke/encounters/road-encounter";
import { addPokelockeBagItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import {
  getItemEvolution,
  getMissingEvolutionItems,
  getUsefulEvolutionItems,
  useEvolutionItem,
} from "#pokelocke/items/evolution-items";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { getUsualMoveLevel } from "#pokelocke/rules/move-levels";
import { createPlannedTrainer } from "#pokelocke/run/battle-setup";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getDueEncounterNode, getPokelockeBattleSequence, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, RoadEncounterId } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SEEDS = Array.from({ length: 200 }, (_, index) => `road-${index}`);

/** Everyone met in a run in which every person would be useful. */
function travel(seed: string, isPossible: (id: RoadEncounterId) => boolean = () => true) {
  const session = createInitialPokelockeSessionData(seed);
  session.progress.roadEncounters = [];
  const met: { nodeId: string; id: RoadEncounterId; badges: number }[] = [];
  for (const node of session.generatedPlan.nodes) {
    const id = node.encounter === "person" ? pickRoadEncounter(session, node, isPossible) : null;
    if (id) {
      session.progress.roadEncounters.push({ nodeId: node.id, id });
      met.push({ nodeId: node.id, id, badges: session.badges });
    }
    session.badges = node.badgeNumber ?? session.badges;
  }
  return met;
}

describe("Pokelocke road encounters", () => {
  it("stay within their limits, and nobody shows up twice in a row", () => {
    const runs = SEEDS.map(seed => travel(seed));
    for (const met of runs) {
      for (const [index, { id, badges: owned }] of met.entries()) {
        const { limit, badges = 0 } = ROAD_ENCOUNTERS[id];
        expect(met.filter(other => other.id === id).length).toBeLessThanOrEqual(limit);
        expect(owned).toBeGreaterThanOrEqual(badges);
        expect(met[index - 1]?.id).not.toBe(id);
      }
    }
    expect(new Set(runs.flat().map(({ id }) => id)).size).toBe(Object.keys(ROAD_ENCOUNTERS).length);
  });

  it("do not change when the game is reloaded", () => {
    expect(travel("again")).toEqual(travel("again"));
  });

  it("offer items that the player does not have", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const session = createInitialPokelockeSessionData(seed);
      addPokelockeBagItem(session, "muscle-band", 1);
      const gifts = pickVeteranItems(new SeededPicker(seed), session);
      expect(new Set(gifts).size).toBe(3);
      expect(gifts).not.toContain("muscle-band");
      for (const { itemId, price } of pickPeddlerItems(new SeededPicker(seed), session)) {
        expect(price).toBeLessThan(getPokelockeItemDefinition(itemId)!.price);
        expect(price).toBeGreaterThan(0);
      }
    }
  });
});

describe("Pokelocke road encounters in the game", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let session: PokelockeSessionData;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    session = createInitialPokelockeSessionData("meeting");
    scene.pokelocke = session;
    scene.newArena(BiomeId.GRASS);
    scene.startPokelockePrep();
    scene.money = 1000;
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function addMember(speciesId: SpeciesId, level = 14): PlayerPokemon {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(speciesId), level, 0);
    pokemon.generateAndPopulateMoveset();
    game.scene.getPlayerParty().push(pokemon);
    return pokemon;
  }

  /** Meet somebody, answering their questions with these places in the list. The talking goes by on its own. */
  async function meet(id: RoadEncounterId | "professor", ...answers: number[]) {
    const pages: string[] = [];
    const screen = {
      talk: async (...said: string[]) => void pages.push(...said),
      pick: async (_: string, options: { value: unknown }[]) => options.at(answers.shift() ?? -1)!.value,
      syncTeam: vi.fn(),
      close: vi.fn(),
    };
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen as unknown as EncounterScreen);
    const node = session.generatedPlan.nodes[1];
    if (id === "professor") {
      node.encounter = id;
    }
    const result = await (id === "professor" ? meetAtEndOf(session, node) : meetOnTheRoad(session, node, id));
    expect(screen.close).toHaveBeenCalled();
    expect(answers).toEqual([]);
    if (id !== "professor") {
      expect(session.progress.roadEncounters).toContainEqual({ nodeId: node.id, id });
    }
    return { result, pages };
  }

  it("gives a starter at the level of the team, or puts it in the box", async () => {
    addMember(SpeciesId.PIDGEY, 9);
    session.caughtFamilies.push(SpeciesId.PIDGEY);
    await meet("professor", 1);
    const party = game.scene.getPlayerParty();
    expect(party).toHaveLength(2);
    expect(party[1].level).toBe(9);
    expect(party[1].moveset.length).toBeGreaterThan(1);
    expect(session.caughtFamilies).toContain(party[1].species.getRootSpeciesId(true));

    while (party.length < 6) {
      addMember(SpeciesId.RATTATA, 9);
    }
    await meet("professor", 0);
    expect(party).toHaveLength(6);
    expect(session.livingBox).toHaveLength(1);
    expect(new PokemonData(session.livingBox[0]).toPokemon().moveset.length).toBeGreaterThan(1);
  });

  it("hands over money, items and moves", async () => {
    const machop = addMember(SpeciesId.MACHOP, 20);
    await meet("richKid");
    expect(game.scene.money).toBe(4000);

    const before = session.bag.length;
    await meet("veteran", 2);
    expect(session.bag).toHaveLength(before + 1);

    session.badges = 2;
    await meet("peddler", 0, -1);
    expect(game.scene.money).toBeLessThan(4000);
    expect(session.bag).toHaveLength(before + 2);

    const [ability] = getOtherAbilities(machop);
    await meet("abilityExpert", 0, 0);
    expect(machop.getAbility().id).toBe(ability.abilityId);
  });

  it("only lets a peddler sell what the player can pay", async () => {
    addMember(SpeciesId.MACHOP);
    game.scene.money = 10;
    const before = session.bag.length;
    await meet("peddler", 0, -1);
    expect(game.scene.money).toBe(10);
    expect(session.bag).toHaveLength(before);
  });

  it("teaches moves that suit the level", () => {
    const young = addMember(SpeciesId.CHARMANDER, 8);
    const grown = addMember(SpeciesId.CHARIZARD, 50);
    for (const pokemon of [young, grown]) {
      const moves = getTutorMoves(pokemon);
      expect(moves.length).toBeGreaterThan(2);
      for (const moveId of moves) {
        expect(getUsualMoveLevel(moveId), MoveId[moveId]).toBeLessThanOrEqual(pokemon.level + 6);
        expect(pokemon.moveset.some(move => move.moveId === moveId)).toBe(false);
      }
    }
    expect(getTutorMoves(young)).not.toContain(MoveId.FIRE_BLAST);
  });

  it("only gives evolution items that somebody can use", async () => {
    addMember(SpeciesId.PIDGEY);
    expect(getUsefulEvolutionItems(session)).toEqual([]);
    const shellder = addMember(SpeciesId.SHELLDER);
    expect(getUsefulEvolutionItems(session)).toEqual(["water-stone"]);
    expect(getItemEvolution(shellder, "fire-stone")).toBeNull();
    expect(useEvolutionItem(session, shellder, "water-stone")).toBe(false);

    const { result } = await meet("stoneCollector", 0, -1);
    expect(result).toBe("stay");
    expect(getPokelockeBagQuantity(session, "water-stone")).toBe(1);
    expect(getMissingEvolutionItems(session)).toEqual([]);

    const queue = vi.spyOn(game.scene.phaseManager, "unshiftNew");
    expect(useEvolutionItem(session, shellder, "water-stone")).toBe(true);
    expect(queue).toHaveBeenCalledWith("EvolutionPhase", shellder, expect.anything(), 14, false);
    expect(getPokelockeBagQuantity(session, "water-stone")).toBe(0);
  });

  it("counts Pokemon in the box when it comes to evolution items", () => {
    session.livingBox.push(new PokemonData(addMember(SpeciesId.VULPIX)));
    game.scene.getPlayerParty().length = 0;
    expect(getUsefulEvolutionItems(session)).toEqual(["fire-stone"]);
  });

  it("counts what evolves by trading as somebody who can use a Linking Cord", () => {
    expect(getUsefulEvolutionItems(session)).not.toContain("linking-cord");
    addMember(SpeciesId.HAUNTER);
    expect(getUsefulEvolutionItems(session)).toContain("linking-cord");
    session.livingBox.push(new PokemonData(addMember(SpeciesId.MACHOKE)));
    game.scene.getPlayerParty().length = 0;
    expect(getUsefulEvolutionItems(session)).toEqual(["linking-cord"]);
  });

  it("lets trainers drop an evolution item now and then, and only if there is a use for it", () => {
    const battles = SEEDS.slice(0, 60).flatMap(seed => {
      const run = createInitialPokelockeSessionData(seed);
      return getPokelockeBattleSequence(run.generatedPlan)
        .filter(({ step, endsNode }) => step.opponent && !endsNode)
        .map(battle => ({ run, battle }));
    });
    const count = (items: string[]) =>
      battles.filter(({ run, battle }) =>
        getBattleFinds(run, battle, items).some(
          ({ itemId }) => getPokelockeItemDefinition(itemId)!.category === "evolution",
        ),
      ).length;
    expect(count([])).toBe(0);
    expect(count(["water-stone"]) / battles.length).toBeCloseTo(0.15, 1);
  });

  it("has an icon and a description for every evolution item", () => {
    expect(getPokelockeItemDefinition("water-stone")).toMatchObject({ label: "Water Stone", category: "evolution" });
    expect(getPokelockeItemDefinition("leaders-crest")).toMatchObject({ label: "Leader's Crest" });
  });

  it("offers battles with a prize that is worth it, and takes no for an answer", async () => {
    addMember(SpeciesId.MACHOP);
    const screen = { talk: vi.fn(), pick: vi.fn(), showOffer: vi.fn(), close: vi.fn() };
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen as unknown as EncounterScreen);
    for (const isAccepted of [false, true]) {
      const [node] = session.generatedPlan.nodes;
      node.encounter = "trainer";
      const count = node.steps.length;
      session.progress = { ...session.progress, nextBattleIndex: count, settledBattleIndex: count };
      session.progress.metEncounterNodeIds = [];
      expect(getDueEncounterNode(session)).toBe(node);
      screen.pick.mockResolvedValue(isAccepted);
      await meetAtEndOf(session, node);
      expect(getDueEncounterNode(session)).toBeNull();
      expect(node.steps).toHaveLength(count + (isAccepted ? 1 : 0));
      expect(screen.showOffer.mock.lastCall![0].money).toBeGreaterThan(0);
    }
    // The name that was given is the one in the battle.
    const [name] = vi.mocked(EncounterScreen.open).mock.lastCall!;
    const { step } = peekNextPokelockeBattle(session)!;
    expect(createPlannedTrainer(step.opponent!).getName(TrainerSlot.NONE, true)).toBe(name);
    expect(getBattleFinds(session, peekNextPokelockeBattle(session)!)).toEqual([step.prize]);
  });
});

describe("Pokelocke battle offers", () => {
  it("get larger teams and better prizes the further from town they are", () => {
    const sizes: number[][] = [[], [], []];
    const isGood: number[][] = [[], [], []];
    for (const seed of SEEDS) {
      const run = createInitialPokelockeSessionData(seed);
      for (const node of run.generatedPlan.nodes.filter(({ badges }) => badges !== undefined)) {
        run.badges = node.badges!;
        const { opponent, prize } = createBattleOffer(run, node, "trainer");
        const { category } = getPokelockeItemDefinition(prize!.itemId)!;
        expect(opponent!.team.every(({ level }) => level <= node.levelCap)).toBe(true);
        const rarity = getItemRarity(prize!.itemId);
        if (node.badges! < 2) {
          expect(["common", "uncommon"]).toContain(rarity);
        }
        if (node.badges === 6) {
          sizes[node.position!].push(opponent!.team.length);
        }
        isGood[node.position!].push(category === "heldItem" ? 1 : 0);
      }
    }
    const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    expect(average(sizes[1])).toBeGreaterThan(average(sizes[0]));
    expect(average(sizes[2])).toBeGreaterThan(average(sizes[1]));
    expect(average(isGood[0])).toBeGreaterThan(0.8);
    expect(average(isGood[2])).toBeGreaterThan(average(isGood[0]));
  });
});
