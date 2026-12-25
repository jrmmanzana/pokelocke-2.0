import { getGameMode } from "#app/game-mode";
import { globalScene } from "#app/global-scene";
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
import { getFinalForm } from "#pokelocke/content/species-pools";
import { askFavor, meetReturning, pickFavor, settleFavor } from "#pokelocke/encounters/favors";
import { getImpression } from "#pokelocke/encounters/first-pokemon";
import {
  draftGiftPokemon,
  evolveTo,
  getAttackTypes,
  getGiftPool,
  isCounter,
  pickGiftPokemon,
  rateStrength,
} from "#pokelocke/encounters/gift-pokemon";
import { meetHealer, meetProfessor, needsBreeder } from "#pokelocke/encounters/helpers";
import { getNatureFor, getWelcomes, seeOff, welcome } from "#pokelocke/encounters/intro";
import * as lines from "#pokelocke/encounters/lines";
import { FIRST_IMPRESSIONS, fillIn } from "#pokelocke/encounters/lines";
import { meetAtEndOf } from "#pokelocke/encounters/road-encounter";
import { meetTrader } from "#pokelocke/encounters/trader";
import { addPokelockeBagItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { recordFinishedRun } from "#pokelocke/rules/legacy-starters";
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

  it("drafts from a wide pool, which leans the other way from the player's first Pokemon", () => {
    const draft = (starter: SpeciesId) =>
      Array.from({ length: 400 }, (_, index) =>
        draftGiftPokemon(new SeededPicker(`${starter}-${index}`), [starter], starter, 12),
      );
    const getStrength = (drafts: SpeciesId[][]) => {
      const totals = drafts.flat().map(speciesId => getFinalForm(speciesId).baseTotal);
      return totals.reduce((sum, total) => sum + total, 0) / totals.length;
    };
    const starters = [SpeciesId.SUNKERN, SpeciesId.PIDGEY, SpeciesId.CHARMANDER, SpeciesId.MEWTWO];
    const drafts = starters.map(draft);
    const strengths = drafts.map(getStrength);
    expect(strengths).toEqual([...strengths].sort((a, b) => b - a));
    expect(strengths[0] - strengths[3]).toBeGreaterThan(50);

    for (const gifts of drafts) {
      const counts = new Map<SpeciesId, number>();
      for (const three of gifts) {
        expect(new Set(three).size).toBe(3);
        for (const speciesId of three) {
          expect(isLegendaryStarter(speciesId)).toBe(false);
          expect(getAttackTypes(speciesId, 12)).not.toEqual([]);
          counts.set(speciesId, (counts.get(speciesId) ?? 0) + 1);
        }
      }
      // The same first Pokemon must not lead to the same few others.
      expect(counts.size).toBeGreaterThan(200);
      expect(Math.max(...counts.values())).toBeLessThan(400 * 0.08);
    }
    // Weak and strong ones can always turn up.
    const mewtwos = drafts[3].flat().map(speciesId => getFinalForm(speciesId).baseTotal);
    expect(Math.max(...mewtwos)).toBeGreaterThanOrEqual(530);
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
    // What the professor makes of it, and a farewell
    expect(pages).toHaveLength(2);
    expect(starter.nature).toBe(Nature.JOLLY);
    expect(starter.hp).toBe(starter.getMaxHp());
  });

  it("has Professor Sean talk about the starter, whatever has become of it", async () => {
    const starter = addMember(SpeciesId.SUNKERN, 5);
    session.caughtFamilies.push(SpeciesId.SUNKERN);
    await seeOff(session, starter, false);
    expect(FIRST_IMPRESSIONS.weak.map(line => fillIn(line, { S: "Sunkern" }))).toContain(pages[0]);

    const lookAgain = async () => {
      pages = [];
      answers = [0];
      await meetProfessor(session);
      return pages[0];
    };
    const { SECOND_LOOKS: looks } = lines;
    expect(looks.weak.map(line => fillIn(line, { S: "Sunkern" }))).toContain(await lookAgain());
    party().splice(0);
    // Traded away
    expect(looks.ordinary).toContain(await lookAgain());
    session.deathBox.push({ pokemon: new PokemonData(starter), levelDied: 5, battleNodeId: "route-1" });
    expect(await lookAgain()).toContain("Sunkern");
    expect(vi.mocked(EncounterScreen.open).mock.calls.every(([name]) => name === "Professor Sean")).toBe(true);
  });

  it("only has Professor Sean tease the player about what happened in the last run", async () => {
    const system = globalScene.gameData.pokelocke;
    const { knowsRules, lastRun } = system;
    const { WELCOMES, WELCOMES_AFTER: after, WELCOMES_AFTER_GIFT_LOSS, WELCOMES_AFTER_LOSS } = lines;
    try {
      system.knowsRules = true;
      system.lastRun = undefined;
      expect(getWelcomes(system)).toEqual(WELCOMES.again);

      const starter = addMember(SpeciesId.SUNKERN, 5);
      session.caughtFamilies.push(SpeciesId.SUNKERN);
      answers = [0];
      await meetProfessor(session);
      const gift = session.progress.professorGift!;
      expect(session.caughtFamilies).toContain(getPokemonSpecies(gift).getRootSpeciesId(true));

      recordFinishedRun(system, session);
      expect(system.lastRun).toEqual({ badges: 0, isWon: false });
      expect(getWelcomes(system)).toEqual([...WELCOMES.again, ...after.instant]);

      starter.species = getPokemonSpecies(SpeciesId.SUNFLORA);
      for (const pokemon of [starter, party().at(-1)!]) {
        session.deathBox.push({ pokemon: new PokemonData(pokemon), levelDied: 5, battleNodeId: "route-1" });
      }
      session.badges = 8;
      recordFinishedRun(system, session);
      expect(system.lastRun).toEqual({
        badges: 8,
        isWon: false,
        fallenStarter: SpeciesId.SUNKERN,
        fallenGift: gift,
      });
      const all = [...WELCOMES.again, ...after.league, ...WELCOMES_AFTER_LOSS, ...WELCOMES_AFTER_GIFT_LOSS];
      expect(getWelcomes(system)).toEqual(all);

      recordFinishedRun(system, session, true);
      expect(getWelcomes(system)).toEqual(expect.arrayContaining([...after.won]));
      expect(getWelcomes({ ...system, lastRun: { badges: 1, isWon: false } })).toContain(after.early[0]);
      expect(getWelcomes({ ...system, lastRun: { badges: 7, isWon: false } })).toContain(after.late[0]);
    } finally {
      system.knowsRules = knowsRules!;
      system.lastRun = lastRun;
    }
  });

  it("knows a weak first Pokemon from a strong one", () => {
    const impressions = [SpeciesId.SUNKERN, SpeciesId.RIOLU, SpeciesId.CHARMANDER, SpeciesId.DRATINI, SpeciesId.MEWTWO];
    expect(impressions.map(getImpression)).toEqual(["weak", "ordinary", "ordinary", "strong", "legendary"]);
    expect(getImpression(SpeciesId.MAGIKARP)).toBe("weak");
  });

  it("always has the same thing to say about Grimer", async () => {
    for (const speciesId of [SpeciesId.GRIMER, SpeciesId.ALOLA_GRIMER]) {
      pages = [];
      await seeOff(session, addMember(speciesId, 5), false, true, true);
      expect(pages[0]).toBe(lines.FIRST_IMPRESSION_OF_GRIMER);
    }
  });

  it("has Professor Sean make fun of a good pick, and of no other", async () => {
    addMember(SpeciesId.SUNKERN, 5);
    session.caughtFamilies.push(SpeciesId.SUNKERN);
    const mockery = (name: string) => lines.GOOD_PICKS.map(line => fillIn(line, { G: name }));
    const seen = new Set<boolean>();
    for (let index = 0; index < 12; index++) {
      session.runSeed = `good-pick-${index}`;
      pages = [];
      answers = [0];
      await meetProfessor(session);
      const gift = session.progress.professorGift!;
      const isGood = rateStrength(gift) >= 1;
      const name = getPokemonSpecies(gift).getName();
      expect(pages.some(page => mockery(name).includes(page))).toBe(isGood);
      seen.add(isGood);
    }
    expect(seen.size).toBe(2);
  });

  it("gives a helpless starter some company right away", async () => {
    const starter = addMember(SpeciesId.MAGIKARP, 5);
    session.caughtFamilies.push(SpeciesId.MAGIKARP);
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
