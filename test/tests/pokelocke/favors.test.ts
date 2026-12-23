import { getGameMode } from "#app/game-mode";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { getNatureStatMultiplier } from "#data/nature";
import { AbilityId } from "#enums/ability-id";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { Nature } from "#enums/nature";
import { SpeciesId } from "#enums/species-id";
import { EFFECTIVE_STATS } from "#enums/stat";
import type { PlayerPokemon } from "#field/pokemon";
import { getItemRarity } from "#pokelocke/content/item-odds";
import { askFavor, meetReturning, pickFavor, settleFavor } from "#pokelocke/encounters/favors";
import { evolveTo, getGiftPool, isCounter, pickGiftPokemon } from "#pokelocke/encounters/gift-pokemon";
import { meetHealer, needsBreeder } from "#pokelocke/encounters/helpers";
import { getNatureFor, seeOff, welcome } from "#pokelocke/encounters/intro";
import { meetAtEndOf } from "#pokelocke/encounters/road-encounter";
import { meetTrader } from "#pokelocke/encounters/trader";
import { addPokelockeBagItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { isLegendaryStarter } from "#pokelocke/rules/unlocks";
import { countLiving, getPartyLimit } from "#pokelocke/run/living-box";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { FavorId, PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import * as pcVisit from "#pokelocke/town/pc-visit";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import * as menu from "#pokelocke/ui/menu";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SEEDS = Array.from({ length: 40 }, (_, index) => `favor-${index}`);

describe("Pokelocke helpers and favors", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let session: PokelockeSessionData;
  let pages: string[];
  let answers: number[];
  let screen: EncounterScreen;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    session = createInitialPokelockeSessionData("favor");
    scene.pokelocke = session;
    scene.newArena(BiomeId.GRASS);
    scene.startPokelockePrep();
    scene.money = 5000;
    pages = [];
    answers = [];
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    vi.spyOn(menu, "say").mockImplementation(async text => void pages.push(text));
    vi.spyOn(pcVisit, "openMoves").mockResolvedValue();
    screen = {
      talk: async (...said: string[]) => void pages.push(...said),
      pick: async (_: string, options: { value: unknown }[]) => options.at(answers.shift() ?? -1)!.value,
      healTeam: vi.fn(),
      syncTeam: vi.fn(),
      close: vi.fn(),
    } as unknown as EncounterScreen;
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const party = () => game.scene.getPlayerParty();

  function addMember(speciesId: SpeciesId, level = 25): PlayerPokemon {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(speciesId), level, 0);
    pokemon.generateAndPopulateMoveset();
    party().push(pokemon);
    return pokemon;
  }

  /** Win everything up to the end of a route. */
  function reachEndOf(node: PokelockeNodePlan): PokelockeNodePlan {
    const battles = getPokelockeBattleSequence(session.generatedPlan);
    const index = battles.findIndex(battle => battle.node === node && battle.endsNode) + 1;
    session.progress.nextBattleIndex = index;
    session.progress.settledBattleIndex = index;
    session.badges = node.badges!;
    return node;
  }

  const getRoutes = () => session.generatedPlan.nodes.filter(({ kind }) => kind === PokelockeNodeKind.ROUTE);
  const isBeforeGym = (node: PokelockeNodePlan) => {
    const { nodes } = session.generatedPlan;
    return nodes[nodes.indexOf(node) + 1].kind === PokelockeNodeKind.GYM;
  };

  // #region Gifts

  it("offers three Pokemon that can attack, one of them good against the gym", () => {
    for (const seed of SEEDS) {
      const { generatedPlan } = createInitialPokelockeSessionData(seed);
      const gym = generatedPlan.nodes.find(({ badgeNumber }) => badgeNumber === 1)!;
      const gifts = pickGiftPokemon(new SeededPicker(seed), [SpeciesId.CHARMANDER], gym.type!, gym.levelCap);
      expect(new Set(gifts).size).toBe(3);
      expect(gifts.some(speciesId => isCounter(speciesId, gym.type!, gym.levelCap))).toBe(true);
      expect(gifts).not.toContain(SpeciesId.CHARMANDER);
      for (const speciesId of gifts) {
        expect(isLegendaryStarter(speciesId)).toBe(false);
        expect(Object.hasOwn(pokemonPrevolutions, speciesId)).toBe(false);
      }
    }
    expect(getGiftPool([])).toContain(SpeciesId.DRATINI);
    for (const speciesId of [SpeciesId.MEWTWO, SpeciesId.MEW, SpeciesId.NIHILEGO, SpeciesId.GREAT_TUSK]) {
      expect(getGiftPool([])).not.toContain(speciesId);
    }
  });

  it("sends a breeder before a gym when hardly anybody is left, once", async () => {
    addMember(SpeciesId.PIDGEOTTO, 40);
    const node = reachEndOf(getRoutes().filter(isBeforeGym)[4]);
    expect(needsBreeder(session)).toBe(true);
    // Lent out or boxed, they all count.
    session.favor = { id: "lend", badges: 5, pokemon: new PokemonData(party()[0]) };
    session.livingBox.push(new PokemonData(party()[0]), new PokemonData(party()[0]));
    expect(countLiving(session)).toBe(4);
    expect(needsBreeder(session)).toBe(false);
    session.favor = undefined;
    session.livingBox = [];

    answers = [0];
    await meetAtEndOf(session, node);
    expect(party()).toHaveLength(2);
    const { species, level } = party()[1];
    expect(level).toBe(40);
    expect(species.speciesId).toBe(evolveTo(species.getRootSpeciesId(true), 40));
    expect(party()[1].moveset.length).toBeGreaterThan(0);
    expect(needsBreeder(session)).toBe(false);
  });

  it("does not send one before gym 1, or when the road goes on", () => {
    addMember(SpeciesId.PIDGEOTTO);
    for (const node of getRoutes()) {
      reachEndOf(node);
      expect(needsBreeder(session)).toBe(isBeforeGym(node) && node.badges! > 0);
    }
  });

  it("has a champion heal the party twice in the hideout", async () => {
    const hideout = session.generatedPlan.nodes.find(({ kind }) => kind === PokelockeNodeKind.EVIL_TEAM)!;
    expect(hideout.steps.map(({ healer }) => healer !== undefined)).toEqual([false, true, false, true]);
    expect(hideout.steps.reduce((sum, { opponent }) => sum + opponent!.team.length, 0)).toBe(12);
    await meetHealer(session, hideout, hideout.steps[1]);
    await meetHealer(session, hideout, hideout.steps[3]);
    expect(screen.healTeam).toHaveBeenCalledTimes(2);
    expect(pages[0]).toContain(session.generatedPlan.evilTeamName);
    expect(pages[1]).toContain("legendary");
  });

  // #endregion
  // #region Favors

  it("borrows a Pokemon, and brings it back after the gym with a new move", async () => {
    const lent = addMember(SpeciesId.MACHOP);
    addMember(SpeciesId.PIDGEY);
    const node = getRoutes().find(route => route.badges! > 0 && !isBeforeGym(route))!;
    reachEndOf(node);
    addPokelockeBagItem(session, "leftovers", 1);
    answers = [0];
    await askFavor(session, node, "lend");
    expect(party()).toHaveLength(1);
    expect(countLiving(session)).toBe(2);
    expect(pickFavor(session, node)).toBeNull();

    // The same goes for a session that was loaded from a save.
    session.favor = JSON.parse(JSON.stringify(session.favor));
    await settleFavor(session);
    expect(party()).toHaveLength(1);
    session.badges++;
    await settleFavor(session);
    expect(session.favor).toBeUndefined();
    expect(party()[1].id).toBe(lent.id);
    const taught = session.newMoves!.at(-1)!;
    expect(taught.pokemonId).toBe(lent.id);
    expect(lent.moveset.some(({ moveId }) => moveId === taught.moveId)).toBe(false);
  });

  it("puts a borrowed Pokemon in the box when the party is full", async () => {
    addMember(SpeciesId.MACHOP);
    addMember(SpeciesId.PIDGEY);
    const node = reachEndOf(getRoutes().find(route => route.badges! > 0 && !isBeforeGym(route))!);
    answers = [0];
    await askFavor(session, node, "lend");
    while (party().length < 6) {
      addMember(SpeciesId.RATTATA);
    }
    session.badges++;
    await settleFavor(session);
    expect(party()).toHaveLength(6);
    expect(session.livingBox).toHaveLength(1);
  });

  it("only asks to borrow when there is another route before the next town", () => {
    addMember(SpeciesId.MACHOP);
    addMember(SpeciesId.PIDGEY);
    session.progress.askedFavors = ["egg", "hurt", "inventor"];
    for (const node of getRoutes()) {
      reachEndOf(node);
      expect(pickFavor(session, node)).toBe(isBeforeGym(node) ? null : "lend");
    }
  });

  it("has an egg take up a place until it hatches after the gym", async () => {
    while (party().length < 6) {
      addMember(SpeciesId.RATTATA);
    }
    const node = reachEndOf(getRoutes()[5]);
    answers = [0, 2];
    await askFavor(session, node, "egg");
    expect(party()).toHaveLength(5);
    expect(getPartyLimit(session)).toBe(5);
    expect(session.livingBox).toHaveLength(1);
    // An egg does not count as somebody who can fight.
    expect(countLiving(session)).toBe(6);

    session.badges++;
    await settleFavor(session);
    expect(getPartyLimit(session)).toBe(6);
    expect(party()).toHaveLength(6);
    expect(party()[5].level).toBe(25);
  });

  it("leaves everything as it was after a no", async () => {
    addMember(SpeciesId.MACHOP);
    addMember(SpeciesId.PIDGEY);
    addPokelockeBagItem(session, "super-potion", 2);
    const potions = getPokelockeBagQuantity(session, "super-potion");
    const node = reachEndOf(getRoutes()[5]);
    for (const id of ["lend", "egg", "hurt", "inventor"] as FavorId[]) {
      await askFavor(session, node, id);
      expect(session.favor).toBeUndefined();
    }
    expect(party()).toHaveLength(2);
    expect(game.scene.money).toBe(5000);
    expect(getPokelockeBagQuantity(session, "super-potion")).toBe(potions);
    expect(pickFavor(session, node)).toBeNull();
  });

  it("pays back potions with a rare item, two routes later", async () => {
    addPokelockeBagItem(session, "super-potion", 2);
    const potions = getPokelockeBagQuantity(session, "super-potion");
    const routes = getRoutes();
    const node = reachEndOf(routes[5]);
    answers = [0];
    await askFavor(session, node, "hurt");
    expect(getPokelockeBagQuantity(session, "super-potion")).toBe(potions - 2);
    expect(routes[7].encounter).toBe("parent");
    const before = new Set(session.bag.map(({ itemId }) => itemId));
    await meetReturning(session, "parent");
    const [gift] = session.bag.filter(({ itemId }) => !before.has(itemId));
    expect(getItemRarity(gift.itemId)).toBe("rare");
    expect(session.favor).toBeUndefined();
  });

  it("pays back the inventor's loan with an item that fits, or three times over", async () => {
    addMember(SpeciesId.RATICATE);
    const routes = getRoutes();
    const node = reachEndOf(routes[5]);
    answers = [0];
    await askFavor(session, node, "inventor");
    expect(game.scene.money).toBe(3000);
    expect(routes[7].encounter).toBe("inventor");
    await meetReturning(session, "inventor");
    expect(game.scene.money).toBe(9000);

    addMember(SpeciesId.EEVEE);
    const before = session.bag.length;
    await meetReturning(session, "inventor");
    expect(session.bag).toHaveLength(before + 1);
    expect(game.scene.money).toBe(9000);
  });

  it("has whoever was saved from the grunt come back before the hideout", async () => {
    addMember(SpeciesId.MACHOP);
    const gym = session.generatedPlan.nodes.find(({ encounter }) => encounter === "friend")!;
    expect(gym.badgeNumber).toBe(4);
    const before = session.bag.length;
    await meetReturning(session, "friend");
    expect(session.bag.length).toBeGreaterThan(before);
    expect(pages[0]).toContain(session.generatedPlan.evilTeamName);
  });

  // #endregion

  it("trades for exactly what was shown, in the same place", async () => {
    const wanted = addMember(SpeciesId.MACHOP);
    addMember(SpeciesId.MACHOP);
    answers = [-1];
    await meetTrader(session, screen, new SeededPicker("trade"));
    expect(party()[0]).toBe(wanted);

    const ids = party().map(({ id }) => id);
    answers = [0];
    await meetTrader(session, screen, new SeededPicker("trade"));
    expect(party()).toHaveLength(2);
    const changed = party().findIndex(({ id }, index) => id !== ids[index]);
    expect(party()[1 - changed].id).toBe(ids[1 - changed]);
    expect(party()[changed].level).toBe(25);
    expect(pages.at(-1)).toContain(party()[changed].getNameToRender());
    expect(party()[changed].getAbility().id).not.toBe(AbilityId.NONE);
  });

  // #region Intro

  it("knows the nature for every pair of stats", () => {
    for (const best of EFFECTIVE_STATS) {
      for (const worst of EFFECTIVE_STATS.filter(stat => stat !== best)) {
        const nature = getNatureFor(best, worst);
        expect(getNatureStatMultiplier(nature, best)).toBeCloseTo(1.1);
        expect(getNatureStatMultiplier(nature, worst)).toBeCloseTo(0.9);
      }
    }
  });

  it("explains the rules only to those who want to hear them", async () => {
    answers = [1];
    await welcome();
    expect(pages).toHaveLength(0);
    answers = [0];
    await welcome();
    expect(pages.length).toBeGreaterThan(3);
  });

  it("asks what a carried over Pokemon is like", async () => {
    const starter = addMember(SpeciesId.CHARMANDER, 5);
    // Speed, then Special Attack out of what is left
    answers = [4, 2];
    await seeOff(session, starter, true);
    expect(pages).toHaveLength(1);
    expect(starter.nature).toBe(Nature.JOLLY);
    expect(starter.hp).toBe(starter.getMaxHp());
  });

  it("gives a helpless starter some company right away", async () => {
    const starter = addMember(SpeciesId.MAGIKARP, 5);
    answers = [0];
    await seeOff(session, starter, false);
    expect(party()).toHaveLength(2);
    expect(session.generatedPlan.nodes.some(({ encounter }) => encounter === "professor")).toBe(false);
  });

  // #endregion

  it("never leaves a promise open at the end of the run", () => {
    for (const seed of SEEDS) {
      session = createInitialPokelockeSessionData(seed);
      for (const node of getRoutes().filter(({ encounter }) => encounter === "favor")) {
        reachEndOf(node);
        expect(peekNextPokelockeBattle(session)).not.toBeNull();
        expect(getRoutes()[getRoutes().indexOf(node) + 2]?.encounter).toBe("person");
      }
    }
  });
});
