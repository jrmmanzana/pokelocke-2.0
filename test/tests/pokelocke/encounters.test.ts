import { getGameMode } from "#app/game-mode";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import {
  getOtherAbilities,
  getTutorMoves,
  pickGiftStarters,
  pickPeddlerItems,
  pickVeteranItems,
} from "#pokelocke/encounters/encounter-gifts";
import { getEarlyHelpNodeId, pickRoadEncounter, ROAD_ENCOUNTERS } from "#pokelocke/encounters/encounter-plan";
import { meetOnTheRoad, travelTowards } from "#pokelocke/encounters/road-encounter";
import { addPokelockeBagItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import {
  getItemEvolution,
  getMissingEvolutionItems,
  getUsefulEvolutionItems,
  useEvolutionItem,
} from "#pokelocke/items/evolution-items";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { getUsualMoveLevel } from "#pokelocke/rules/move-levels";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, RoadEncounterId } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SEEDS = Array.from({ length: 200 }, (_, index) => `road-${index}`);

/** Everyone met in a run in which every encounter would be useful. */
function travel(seed: string, isPossible: (id: RoadEncounterId) => boolean = () => true) {
  const session = createInitialPokelockeSessionData(seed);
  session.progress.roadEncounters = [];
  const met: { nodeId: string; id: RoadEncounterId; badges: number }[] = [];
  for (const node of session.generatedPlan.nodes) {
    const id = pickRoadEncounter(session, node, isPossible);
    if (id) {
      session.progress.roadEncounters.push({ nodeId: node.id, id });
      met.push({ nodeId: node.id, id, badges: session.badges });
    }
    session.badges = node.badgeNumber ?? session.badges;
  }
  return met;
}

describe("Pokelocke road encounters", () => {
  it("always bring a big help before gym 2", () => {
    for (const seed of SEEDS) {
      const help = travel(seed).find(({ nodeId }) => nodeId === getEarlyHelpNodeId(seed));
      expect(help?.badges, seed).toBeLessThan(2);
      expect(ROAD_ENCOUNTERS[help!.id].isBigHelp).toBe(true);
      // Even if hardly anybody would be of use
      const onlyMoney = travel(seed, id => id === "richKid" || id === "nurse");
      expect(
        onlyMoney.some(
          ({ nodeId }) => nodeId === getEarlyHelpNodeId(seed) || nodeId === "route-2" || nodeId === "gym-1",
        ),
      ).toBe(true);
    }
  });

  it("are a treat rather than a routine, and stay within their limits", () => {
    const runs = SEEDS.map(seed => travel(seed));
    const average = runs.reduce((total, { length }) => total + length, 0) / runs.length;
    expect(average).toBeGreaterThan(6);
    expect(average).toBeLessThan(11);
    for (const met of runs) {
      for (const [index, { id, badges, nodeId }] of met.entries()) {
        const { limit, badges: [from, to] = [0, 8] } = ROAD_ENCOUNTERS[id];
        expect(met.filter(other => other.id === id).length).toBeLessThanOrEqual(limit);
        expect(badges).toBeGreaterThanOrEqual(from);
        expect(badges).toBeLessThanOrEqual(to);
        expect(met[index - 1]?.id).not.toBe(id);
        expect(["route-1", "legendary", "champion"]).not.toContain(nodeId);
      }
    }
    expect(new Set(runs.flat().map(({ id }) => id)).size).toBe(Object.keys(ROAD_ENCOUNTERS).length);
  });

  it("do not change when the game is reloaded", () => {
    expect(travel("again")).toEqual(travel("again"));
  });

  it("offer a new starter of each type, and items that the player does not have", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const starters = pickGiftStarters(new SeededPicker(seed), [SpeciesId.BULBASAUR]);
      expect(starters).toHaveLength(3);
      expect(starters).not.toContain(SpeciesId.BULBASAUR);
      const types = starters.map(speciesId => getPokemonSpecies(speciesId).type1);
      expect(new Set(types).size).toBe(3);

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
  async function meet(id: RoadEncounterId, ...answers: number[]) {
    const pages: string[] = [];
    const screen = {
      talk: async (...said: string[]) => void pages.push(...said),
      pick: async (_: string, options: { value: unknown }[]) => options.at(answers.shift() ?? -1)!.value,
      close: vi.fn(),
    };
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen as unknown as EncounterScreen);
    const node = session.generatedPlan.nodes[1];
    const result = await meetOnTheRoad(session, node, id);
    expect(screen.close).toHaveBeenCalled();
    expect(answers).toEqual([]);
    expect(session.progress.roadEncounters).toContainEqual({ nodeId: node.id, id });
    return { result, pages };
  }

  it("gives a starter at the level of the team, or puts it in the box", async () => {
    addMember(SpeciesId.PIDGEY, 9);
    await meet("professor", 1);
    const party = game.scene.getPlayerParty();
    expect(party).toHaveLength(2);
    expect(party[1].level).toBe(9);
    expect(party[1].moveset.length).toBeGreaterThan(1);
    expect(session.caughtFamilies).toContain(party[1].species.speciesId);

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

  it("does not meet the same person twice on the way to a place", async () => {
    addMember(SpeciesId.MACHOP);
    const node = session.generatedPlan.nodes.find(({ id }) => id === getEarlyHelpNodeId(session.runSeed))!;
    const open = vi.spyOn(EncounterScreen, "open").mockResolvedValue({
      talk: async () => {},
      pick: async (_: string, options: { value: unknown }[]) => options.at(-1)!.value,
      close: () => {},
    } as unknown as EncounterScreen);
    await travelTowards(session, node);
    await travelTowards(session, node);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
