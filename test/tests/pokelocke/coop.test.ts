/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getGameMode } from "#app/game-mode";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { UiMode } from "#enums/ui-mode";
import { getItemRarity } from "#pokelocke/content/item-odds";
import { getCoopHost } from "#pokelocke/coop/coop-host";
import { decide } from "#pokelocke/coop/deciding";
import { pickFork } from "#pokelocke/coop/fork";
import { addFind, isLootDue, LootShare, MAX_LOOT } from "#pokelocke/coop/loot";
import { addSecondOpponent } from "#pokelocke/coop/opponents";
import { getBattleOrder, getReplacements, hasCoopRoom, isPartners, isUpToFriend } from "#pokelocke/coop/owners";
import {
  closePartnerTown,
  isPartnerBusy,
  openPartnerKit,
  openPartnerTown,
  startPartnerEvolutions,
} from "#pokelocke/coop/partner-town";
import { haggleTogether } from "#pokelocke/coop/peddler";
import { getAmounts, payTogether, sendMoney } from "#pokelocke/coop/purse";
import { isSoldOut } from "#pokelocke/coop/shared-stock";
import { addSpoils, getSpoils, noteCoopWin } from "#pokelocke/coop/spoils";
import { carryOutTrade, getTradeProblem } from "#pokelocke/coop/trade";
import { createBattleOffer, createDuels, pickGreatPrizes } from "#pokelocke/encounters/battle-offers";
import { getTutorMoves } from "#pokelocke/encounters/encounter-gifts";
import * as giftPokemon from "#pokelocke/encounters/gift-pokemon";
import { meetAtEndOf, meetOnTheRoad } from "#pokelocke/encounters/road-encounter";
import { meetTrader } from "#pokelocke/encounters/trader";
import {
  addPokelockeBagItem,
  asPartner,
  countInAllBags,
  getAllBagItems,
  getPokelockeBagQuantity,
  giveUpTogether,
} from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, TYPE_BOOSTER_ITEM_IDS } from "#pokelocke/items/item-catalog";
import { isLegalChoice } from "#pokelocke/pvp/boss-options";
import { PvpGuest } from "#pokelocke/pvp/guest";
import { getLastFriend } from "#pokelocke/pvp/last-room";
import type { OpenLink, PvpListener } from "#pokelocke/pvp/link";
import type { BossAsk, BossChoice, PvpMessage } from "#pokelocke/pvp/protocol";
import { waitInRoom } from "#pokelocke/pvp/room-menu";
import { getRoomStatus } from "#pokelocke/pvp/room-status";
import { closeRoom, noteRoom, startHosting, stopHosting } from "#pokelocke/pvp/rooms";
import { addTaughtMove, getNewMoves } from "#pokelocke/rules/move-pool";
import { canThrowBallOnCurrentPokelockeRoute } from "#pokelocke/run/route-catch-ledger";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getRunMode } from "#pokelocke/run/run-mode";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence, peekPreviousPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSystemData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getSellPrice } from "#pokelocke/town/shop-inventory";
import * as townShop from "#pokelocke/town/town-shop";
import { getTownShop } from "#pokelocke/town/town-shop";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { formatPrice } from "#pokelocke/ui/format";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** A room without a network. Messages are copied, as they would be on their way. */
function createRoom() {
  const members = new Map<string, PvpListener>();
  const log: PvpMessage[] = [];
  const openLink: OpenLink = (_code, role, listener) => {
    members.set(role, listener);
    queueMicrotask(listener.onOpen);
    return {
      isOpen: true,
      send(message) {
        log.push(message);
        queueMicrotask(() => {
          for (const [name, member] of members) {
            if (name !== role) {
              member.onMessage(JSON.parse(JSON.stringify(message)), role);
            }
          }
        });
      },
      close(farewell) {
        if (farewell) {
          this.send(farewell);
        }
        members.delete(role);
      },
    };
  };
  return { openLink, log, members };
}

describe("Pokelocke co-op", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let guest: PvpGuest | null = null;
  let room: ReturnType<typeof createRoom>;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    room = createRoom();
    game.override
      .battleStyle("double")
      .battleType(BattleType.TRAINER)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.SPLASH, MoveId.TACKLE, MoveId.HARDEN, MoveId.MEMENTO])
      .enemySpecies(SpeciesId.CHANSEY)
      .enemyMoveset(MoveId.SPLASH);
  });

  afterEach(() => {
    guest?.close();
    guest = null;
    stopHosting();
    vi.restoreAllMocks();
  });

  /** The second and the last Pokemon belong to the friend, for whom `decide` plays. */
  async function start(decide: (ask: BossAsk) => BossChoice | null, balls = 0) {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GENGAR, SpeciesId.LAPRAS, SpeciesId.PIKACHU);
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    const session = createInitialPokelockeSessionData("coop");
    scene.pokelocke = session;
    session.progress.nextBattleIndex = 1;
    if (balls > 0) {
      session.currentNodeId = "route-1";
      addPokelockeBagItem(session, "master-ball", balls);
      // Each has balls of their own.
      session.coop = { partnerIds: [], partnerBag: [{ itemId: "master-ball", quantity: balls }] };
    }
    const party = scene.getPlayerParty();
    session.coop = { ...session.coop, partnerIds: [party[1].id, party[3].id] };
    const host = startHosting("ABC234", room.openLink, "coop");
    const answer = () => {
      for (const ask of guest?.asks ?? []) {
        const choice = decide(ask);
        if (choice) {
          guest!.choose(ask, choice);
          return;
        }
      }
    };
    guest = new PvpGuest("ABC234", answer, null, room.openLink);
    await vi.waitFor(() => expect(host.isGuestHere).toBe(true));
    host.beginTurn();
  }

  const partner = BattlerIndex.PLAYER_2;

  it("offers to start the run as soon as the friend is in the room", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GENGAR);
    const { ui } = game.scene;
    vi.spyOn(ui, "showText").mockImplementation((_text, _delay, callback) => callback?.());
    const setMode = vi.spyOn(ui, "setMode");
    const getLabels = () =>
      setMode.mock.calls.findLast(([mode]) => mode === UiMode.OPTION_SELECT)?.[1].options.map(({ label }) => label);
    const action = waitInRoom(startHosting("ABC234", room.openLink, "coop"), "Start new run");
    await vi.waitFor(() => expect(getLabels()).toEqual(["Copy link", "Leave room"]));

    guest = new PvpGuest("ABC234", () => {}, null, room.openLink);
    await vi.waitFor(() => expect(getLabels()?.[0]).toBe("Start new run"), { timeout: 3000 });
    setMode.mock.calls.findLast(([mode]) => mode === UiMode.OPTION_SELECT)![1].options[0].handler();
    expect(await action).toBe(true);
  });

  it("knows what kind of run a save is, and which room belongs to it", async () => {
    await start(() => null);
    const session = createInitialPokelockeSessionData("kind");
    expect(getRunMode(session)).toBe("solo");
    // Runs from before rooms were written down
    expect(getRunMode({ ...session, coop: { partnerIds: [] } })).toBe("coop");
    const bossPlayer = { doneJobs: [], offered: {}, gymPicks: {}, championPicks: [], seen: [] };
    expect(getRunMode({ ...session, bossPlayer })).toBe("solo");
    expect(getRunMode({ ...session, bossPlayer: { ...bossPlayer, doneJobs: ["gym-1-prep"] } })).toBe("boss");
    noteRoom(session);
    expect(session.room).toEqual({ code: "ABC234", mode: "coop" });
    expect(getRoomStatus()).toEqual({ code: "ABC234", label: "Co-op", connection: "here" });
    closeRoom();
    expect(getRoomStatus()).toBeNull();
    // The friend may still be there, so the next room is the same one.
    expect(startHosting(undefined, room.openLink, "boss").code).toBe("ABC234");
  });

  it("lets each player command their own Pokemon", async () => {
    await start(({ moves }) => ({ kind: "move", index: 2, targets: moves[2].targets[0] }));
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    const [own, friends] = game.scene.getPlayerField();
    expect(own).toHaveUsedMove(MoveId.SPLASH);
    expect(friends).toHaveUsedMove(MoveId.HARDEN);
  });

  it("aims at whoever the friend picked", async () => {
    await start(() => ({ kind: "move", index: 1, targets: [BattlerIndex.ENEMY_2] }));
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    const [left, right] = game.scene.getEnemyField();
    expect(left).toHaveFullHp();
    expect(right).not.toHaveFullHp();
  });

  it("only lets the friend switch in their own Pokemon", async () => {
    let offered: number[] = [];
    await start(({ switches }) => {
      offered = switches;
      return { kind: "switch", pokemonId: switches[0] };
    });
    const pikachu = game.scene.getPlayerParty()[3];
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    expect(offered).toEqual([pikachu.id]);
    expect(game.scene.getPlayerField()[partner].id).toBe(pikachu.id);
    expect(getReplacements(0).map(({ species }) => species.speciesId)).toEqual([SpeciesId.LAPRAS]);
  });

  it("asks the friend who comes in for their fainted Pokemon", async () => {
    await start(({ moves, switches }) =>
      moves.length > 0
        ? { kind: "move", index: 3, targets: [BattlerIndex.ENEMY] }
        : { kind: "switch", pokemonId: switches[0] },
    );
    const pikachu = game.scene.getPlayerParty()[3];
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(game.scene.getPlayerField()[partner].id).toBe(pikachu.id);
    expect(isPartners(pikachu)).toBe(true);
    // With nobody left, they make room for the other player.
    pikachu.hp = 0;
    expect(getReplacements(partner).map(({ species }) => species.speciesId)).toEqual([SpeciesId.LAPRAS]);
  });

  it("shows the friend both teams of their side, but nothing secret about the other", async () => {
    await start(() => null);
    await vi.waitFor(() => expect(guest?.view).toBeTruthy());
    const { own, foes, allyPlan } = guest!.view!;
    expect(own.map(({ isAllys }) => isAllys)).toEqual([true, false, true, false]);
    expect(own.map(({ slot }) => slot)).toEqual([0, 1, null, null]);
    expect(foes).toHaveLength(2);
    expect(JSON.stringify(foes)).not.toContain('moves":');
    expect(allyPlan).toBe("");
    game.move.select(MoveId.TACKLE, 0, BattlerIndex.ENEMY);
    await game.phaseInterceptor.to("SelectTargetPhase");
    await vi.waitFor(() => expect(guest!.view!.allyPlan).toBe("Snorlax: Tackle on Chansey"));
  });

  it("gives each player a wild Pokemon and a catch of their own", async () => {
    game.override.battleType(BattleType.WILD);
    let hasThrown = false;
    await start(({ moves, balls }) => {
      if (balls && balls.length > 0 && !hasThrown) {
        hasThrown = true;
        return { kind: "ball", ball: PokeballType.MASTER_BALL };
      }
      return { kind: "move", index: 0, targets: moves[0].targets[0] };
    }, 1);
    const session = game.scene.pokelocke!;
    const [first, second] = game.scene.getEnemyField();
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();

    expect(first.isActive()).toBe(true);
    expect(session.coop!.partnerIds).toContain(second.id);
    expect(session.routeCatchLedger).toMatchObject([{ isPartners: true, caught: true }]);
    expect(canThrowBallOnCurrentPokelockeRoute(session, true)).toBe(false);
    expect(canThrowBallOnCurrentPokelockeRoute(session)).toBe(true);
    // They have two along already, so there is room for one more.
    expect(game.scene.getPlayerParty().some(({ id }) => id === second.id)).toBe(true);
    expect(hasCoopRoom(session, true)).toBe(false);
    expect(hasCoopRoom(session, false)).toBe(true);
  });

  it("puts one Pokemon of each player in front", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    const party = game.scene.getPlayerParty();
    const [snorlax, gengar, lapras, pikachu] = party;
    party.splice(0, party.length, snorlax, lapras, gengar, pikachu);
    expect(getBattleOrder(session)).toEqual([snorlax, gengar, lapras, pikachu]);
    gengar.hp = 0;
    pikachu.hp = 0;
    expect(getBattleOrder(session)).toEqual([snorlax, lapras, gengar, pikachu]);
  });

  it("goes on when a trainer loses two Pokemon at once with only one left", async () => {
    game.override.moveset([MoveId.SURF, MoveId.SPLASH]).ability(AbilityId.NO_GUARD);
    await start(({ moves }) => ({ kind: "move", index: 1, targets: moves[1].targets[0] }));
    const { scene } = game;
    const { trainer, enemyParty } = scene.currentBattle;
    vi.spyOn(trainer!, "isDouble").mockReturnValue(false);
    enemyParty.splice(3);
    while (enemyParty.length < 3) {
      enemyParty.push(scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.CHANSEY), 50, TrainerSlot.TRAINER));
    }
    for (const enemy of enemyParty) {
      enemy.trainerSlot = TrainerSlot.TRAINER;
    }
    const last = enemyParty[2];
    enemyParty[0].hp = 1;
    enemyParty[1].hp = 1;
    game.move.select(MoveId.SURF);
    await game.toNextTurn();
    expect(scene.getEnemyField(true)).toEqual([last]);
  });

  it("sends whoever fights alone to the front, with only their own Pokemon to follow", async () => {
    await start(() => null);
    const { scene } = game;
    const [snorlax, gengar, lapras, pikachu] = scene.getPlayerParty();
    const order = getBattleOrder(scene.pokelocke!, "partner");
    expect(order).toEqual([gengar, snorlax, lapras, pikachu]);
    expect(getBattleOrder(scene.pokelocke!, "own")[0]).toBe(snorlax);
    scene.currentBattle.double = false;
    scene.getPlayerParty().splice(0, 4, ...order);
    expect(getReplacements(0)).toEqual([pikachu]);
    // Better a friend who steps in than a lost run.
    gengar.hp = 0;
    pikachu.hp = 0;
    expect(getReplacements(0)).toEqual([snorlax, lapras]);
  });

  it("makes both ways past two trainers worth it", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    for (const badges of [0, 3, 6]) {
      session.badges = badges;
      const node = session.generatedPlan.nodes.find(n => n.kind === PokelockeNodeKind.ROUTE && n.badges === badges)!;
      const pair = createBattleOffer(session, node, "duo");
      const great = pickGreatPrizes(new SeededPicker(`great-${badges}`), session);
      const duels = createDuels(session, node, pair, great);
      expect(duels.map(({ duel }) => duel)).toEqual(["own", "partner"]);
      expect(new Set([...great, ...duels.map(({ prize }) => prize!)].map(({ itemId }) => itemId)).size).toBe(4);
      // One of the great ones for both, or something lesser for each.
      const rarities = ["common", "uncommon", "rare", "epic"];
      const rank = (itemId: string) => rarities.indexOf(getItemRarity(itemId));
      expect(Math.min(...great.map(({ itemId }) => rank(itemId)))).toBeGreaterThan(
        Math.max(...duels.map(({ prize }) => rank(prize!.itemId))),
      );
      for (const { opponent } of duels) {
        expect(opponent!.isPair).toBeUndefined();
        expect(opponent!.team.length).toBeLessThanOrEqual(3);
        expect(Math.max(...opponent!.team.map(({ level }) => level))).toBeLessThanOrEqual(node.levelCap);
      }
      expect(createDuels(session, node, pair, great)).toEqual(duels);
    }
  });

  it("only asks friends who can both fight whether to split up, on some routes", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    const routes = session.generatedPlan.nodes.filter(({ kind }) => kind === PokelockeNodeKind.ROUTE);
    const forks = routes.map(node => pickFork(session, node));
    expect(new Set(forks)).toEqual(new Set([null, "battle", "reward"]));
    const { coop } = session;
    delete session.coop;
    expect(routes.every(node => pickFork(session, node) === null)).toBe(true);
    session.coop = { ...coop!, partnerIds: [] };
    expect(routes.every(node => pickFork(session, node) === null)).toBe(true);
  });

  it("asks the friend a question while the other player thinks about it too", async () => {
    await start(({ question }) => (question ? { kind: "answer", index: 1 } : null));
    const options = [{ label: "Stick together" }, { label: "Split up" }];
    const getAnswer = getCoopHost()!.askQuestion({ speaker: "Hiker", sprites: ["hiker"], text: "Well?", options });
    expect(await getAnswer()).toBe(1);
  });

  /** The turn that the battle began with is still waiting as well. */
  const getMenu = () => guest!.asks.find(({ menu }) => menu)?.menu;

  /** Walk through the menus of the friend's town by the names of their entries. */
  async function visitTown(...path: string[]) {
    const steps = [...path];
    const seen = new Set<string>();
    await start(({ id, menu }) => {
      if (!menu || seen.has(id) || steps.length === 0) {
        return null;
      }
      seen.add(id);
      const label = steps.shift()!;
      for (const [tab, { entries }] of menu.tabs.entries()) {
        const index = entries.findIndex(entry => entry.label === label);
        if (index >= 0) {
          return { kind: "entry", tab, index };
        }
      }
      throw new Error(`No ${label} in ${JSON.stringify(menu.tabs.map(({ entries }) => entries.map(e => e.label)))}`);
    });
    const { scene } = game;
    const session = scene.pokelocke!;
    vi.spyOn(scene.phaseManager, "getCurrentPhase").mockReturnValue({ phaseName: "PokelockeTownPhase" } as never);
    return {
      session,
      party: scene.getPlayerParty(),
      go: async () => {
        openPartnerTown(session);
        await vi.waitFor(() => expect(steps).toEqual([]));
        // The last step ends with the first menu coming back.
        await vi.waitFor(() => expect(getMenu()?.isRoot).toBe(true));
      },
    };
  }

  it("lets the friend change their own team in town", async () => {
    const { session, party, go } = await visitTown("Pikachu", "Make lead", "Gengar", "Send to box");
    const [snorlax, gengar, lapras, pikachu] = party;
    await go();
    expect(party).toEqual([snorlax, pikachu, lapras]);
    expect(session.livingBox.map(({ id }) => id)).toEqual([gengar.id]);
    expect(isPartners(gengar, session)).toBe(true);
    // Only their own Pokemon are on offer, and the last one stays.
    const [team, box] = getMenu()!.tabs;
    expect(team.entries.map(({ label }) => label)).toEqual(["Pikachu", "Ready to head out"]);
    expect(box.entries.map(({ label }) => label)).toEqual(["Gengar"]);
    closePartnerTown();
  });

  it("lets the friend hand out held items and swap moves", async () => {
    const { session, party, go } = await visitTown("Leftovers", "Gengar", "Pikachu", "Moves", "Thunderbolt", "Splash");
    const [, gengar, , pikachu] = party;
    // The moves of tests are written anew whenever somebody reads them.
    const setMove = vi.spyOn(pikachu, "setMove");
    addTaughtMove(pikachu, MoveId.THUNDERBOLT);
    addPokelockeBagItem(asPartner(session), "leftovers", 1);
    await go();
    expect(session.heldItemSlots).toEqual([{ pokemonId: gengar.id, itemId: "leftovers" }]);
    expect(countInAllBags(session, "leftovers")).toBe(0);
    expect(setMove).toHaveBeenCalledWith(0, MoveId.THUNDERBOLT);
    closePartnerTown();
  });

  it("splits what they earn, and lets them send each other money", async () => {
    const { session, go } = await visitTown("Send money", formatPrice(100));
    const { scene } = game;
    scene.money = 0;
    expect(scene.addMoney(1001)).toBe(501);
    expect(session.coop!.partnerMoney).toBe(500);
    expect(getAmounts(500)).toEqual([100, 500]);
    expect(sendMoney(session, "own", 502)).toBe(false);
    expect(sendMoney(session, "own", 1)).toBe(true);
    expect([scene.money, session.coop!.partnerMoney]).toEqual([500, 501]);
    await go();
    expect([scene.money, session.coop!.partnerMoney]).toEqual([600, 401]);
    closePartnerTown();
    delete session.coop;
    expect(scene.addMoney(100)).toBe(100);
  });

  it("has one of everything rare for both of them", async () => {
    const { session, go } = await visitTown("Leftovers", "Buy 1", "Potion", "Buy 3");
    const shop = getTownShop(session, game.scene.gameData.pokelocke);
    vi.spyOn(townShop, "getTownShop").mockReturnValue({ ...shop, heldItems: ["leftovers"] });
    session.coop!.partnerMoney = 100_000;
    const potions = getPokelockeBagQuantity(asPartner(session), "potion");
    await go();
    expect(getPokelockeBagQuantity(asPartner(session), "leftovers")).toBe(1);
    expect(getPokelockeBagQuantity(asPartner(session), "potion")).toBe(potions + 3);
    const { price } = getPokelockeItemDefinition("leftovers")!;
    expect(session.coop!.partnerMoney).toBe(100_000 - price - 3 * getPokelockeItemDefinition("potion")!.price);
    expect(isSoldOut(session, "leftovers")).toBe(true);
    expect(isSoldOut(session, "potion")).toBe(false);
    // The next town has a stock of its own.
    session.progress.nextBattleIndex += 5;
    expect(isSoldOut(session, "leftovers")).toBe(false);
    closePartnerTown();
  });

  it("lets the friend offer a trade, and the other player accept it", async () => {
    const { session, party, go } = await visitTown("Offer a trade", "Gengar", "Lapras");
    const [snorlax, gengar, lapras, pikachu] = party;
    await go();
    const { offer } = session.coop!;
    expect(offer).toEqual({ by: "partner", gives: gengar.id, wants: lapras.id });
    expect(carryOutTrade(session, offer!)).toBe(true);
    expect(party.filter(pokemon => isPartners(pokemon))).toEqual([lapras, pikachu]);
    expect(party.filter(pokemon => !isPartners(pokemon))).toEqual([snorlax, gengar]);
    closePartnerTown();
  });

  it("sends a present to the box if there is no room, and never leaves anybody alone", async () => {
    await start(() => null);
    const { scene } = game;
    const session = scene.pokelocke!;
    const [snorlax, gengar, lapras, pikachu] = scene.getPlayerParty();
    session.coop!.partnerIds = [gengar.id, lapras.id, pikachu.id];
    expect(getTradeProblem(session, { by: "own", gives: snorlax.id, wants: null })).not.toBeNull();
    expect(getTradeProblem(session, { by: "own", gives: gengar.id, wants: null })).not.toBeNull();
    expect(getTradeProblem(session, { by: "own", gives: snorlax.id, wants: gengar.id })).toBeNull();

    session.livingBox.push(new PokemonData(snorlax));
    const boxed = session.livingBox[0];
    boxed.id = 12345;
    expect(carryOutTrade(session, { by: "own", gives: boxed.id, wants: null })).toBe(true);
    expect(isPartners(boxed, session)).toBe(true);
    // From a party to one that is full
    session.coop!.partnerIds = [gengar.id, lapras.id, pikachu.id];
    const extra = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.PIDGEY), 50);
    scene.getPlayerParty().push(extra);
    expect(carryOutTrade(session, { by: "own", gives: extra.id, wants: null })).toBe(true);
    expect(session.livingBox.map(({ id }) => id)).toContain(extra.id);
    expect(isPartners(extra, session)).toBe(true);
    expect(scene.getPlayerParty()).toHaveLength(4);
  });

  it("evolves the friend's Pokemon once both leave", async () => {
    const { session, party, go } = await visitTown("Thunder Stone", "Pikachu");
    const pikachu = party[3];
    addPokelockeBagItem(asPartner(session), "thunder-stone", 1);
    await go();
    expect(session.coop!.evolutions).toEqual([{ pokemonId: pikachu.id, itemId: "thunder-stone" }]);
    const unshift = vi.spyOn(game.scene.phaseManager, "unshiftNew").mockImplementation(() => {});
    startPartnerEvolutions(session);
    expect(unshift).toHaveBeenCalledWith("EvolutionPhase", pikachu, expect.anything(), pikachu.level, false);
    expect(countInAllBags(session, "thunder-stone")).toBe(0);
    closePartnerTown();
  });

  /** Meet somebody on the road. Both players answer with these places in the list, one question after the other. */
  async function meetTogether(own: number[], partners: number[]) {
    const pages: string[] = [];
    const asked: string[] = [];
    await start(({ question }) => {
      if (!question) {
        return null;
      }
      asked.push(question.text);
      const { length } = question.options;
      const index = length > 1 ? (partners.shift() ?? -1) : 0;
      return { kind: "answer", index: index < 0 ? length + index : index };
    });
    const screen = {
      speaker: "Somebody",
      spriteKeys: ["hiker"],
      said: [] as string[],
      talk: async (...said: string[]) => {
        pages.push(...said);
        screen.said.push(...said);
      },
      takeSaid: () => screen.said.splice(0),
      pick: async (_: string, options: { value: unknown }[]) => options.at(own.shift() ?? -1)!.value,
      wait: vi.fn(),
      syncTeam: vi.fn(),
      close: vi.fn(),
    };
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen as unknown as EncounterScreen);
    const { scene } = game;
    vi.spyOn(scene.ui, "fadeOut").mockResolvedValue();
    vi.spyOn(scene.ui, "fadeIn").mockResolvedValue();
    const session = scene.pokelocke!;
    const node = session.generatedPlan.nodes.find(({ kind }) => kind === PokelockeNodeKind.ROUTE)!;
    return { session, node, pages, asked, party: scene.getPlayerParty(), screen: screen as unknown as EncounterScreen };
  }

  it("lets both have a say in what they take, and tells the friend how it ends", async () => {
    const { session, node, asked, pages } = await meetTogether([0, 1], [1, 1]);
    await meetOnTheRoad(session, node, "veteran");
    // Who gets it is settled later.
    expect(session.coop!.loot).toHaveLength(1);
    expect(asked[1]).toContain("Your friend says");
    await vi.waitFor(() => expect(asked.at(-1)).toBe(pages.at(-1)));
  });

  it("gives up on a favor that they cannot agree on", async () => {
    const { session, screen } = await meetTogether([0, 0, 0], [1, 1, 1]);
    const options = [
      { label: "Pay", value: true },
      { label: "No, thanks", value: false },
    ];
    expect(await decide(screen, "Well?", options, "wayOut")).toBe(false);
    expect(session.favor).toBeUndefined();
  });

  it("only lets the owner trade a Pokemon away", async () => {
    // Whoever runs the game would say no.
    const { session, party, screen } = await meetTogether([-1, -1, -1], [0]);
    const gengar = party[1];
    vi.spyOn(SeededPicker.prototype, "pickUnique").mockReturnValueOnce([gengar]);
    await meetTrader(session, screen, new SeededPicker("trade"));
    expect(party).toHaveLength(4);
    expect(party).not.toContain(gengar);
    expect(isPartners(party[1], session)).toBe(true);
    expect(party.map(pokemon => isPartners(pokemon, session))).toEqual([false, true, false, true]);
  });

  it("lets the friend pick the move for their own Pokemon, and make room for it", async () => {
    // Both send Gengar to the tutor. The friend takes the first move, and forgets the second one.
    const { session, node, party } = await meetTogether([1], [1, 0, 1]);
    const gengar = party[1];
    const setMove = vi.spyOn(gengar, "setMove");
    const [moveId] = getTutorMoves(gengar);
    await meetOnTheRoad(session, node, "moveTutor");
    expect(gengar.usedTMs).toContain(moveId);
    expect(setMove).toHaveBeenCalledWith(1, moveId);
    expect(getNewMoves(session, gengar.id)).toEqual([]);
  });

  it("has a Pokemon for each of them", async () => {
    const { session, node, party } = await meetTogether([1], [2]);
    node.encounter = "professor";
    session.caughtFamilies.push(SpeciesId.MEWTWO, SpeciesId.SUNKERN);
    const draft = vi.spyOn(giftPokemon, "draftGiftPokemon");
    await meetAtEndOf(session, node);
    // What each of them gets to pick from depends on their own first Pokemon.
    expect(draft.mock.calls.map(([, , starter]) => starter)).toEqual([SpeciesId.MEWTWO, SpeciesId.SUNKERN]);
    expect(party).toHaveLength(6);
    expect(party.slice(4).map(pokemon => isPartners(pokemon, session))).toEqual([false, true]);
    expect(party[4].species.speciesId).not.toBe(party[5].species.speciesId);
  });

  it("sells to both at once, but nothing twice", async () => {
    // Both want the first thing. Then one takes it while the other takes the second, and both leave.
    const { session, screen, asked } = await meetTogether([0, 0, -1], [0, 1, -1]);
    const stock = [
      { itemId: "leftovers", price: 300 },
      { itemId: "muscle-band", price: 200 },
      { itemId: "wise-glasses", price: 100 },
    ];
    game.scene.money = 1000;
    session.coop!.partnerMoney = 1000;
    await haggleTogether(session, screen, stock);
    expect(asked[1]).toContain("You both want the Leftovers");
    expect([game.scene.money, session.coop!.partnerMoney]).toEqual([700, 800]);
    expect(stock.map(({ itemId }) => itemId)).toEqual(["wise-glasses"]);
    expect(getPokelockeBagQuantity(session, "leftovers")).toBe(1);
  });

  it("lets the friend keep what the run brings, also if somebody else takes their place", async () => {
    const system = (): PokelockeSystemData => ({
      previousRunCaughtFamilies: [],
      permanentStarterUnlocks: [],
      townUpgradeUnlocks: [],
      achievementProgress: {},
    });
    const session = createInitialPokelockeSessionData("spoils");
    session.coop = { partnerIds: [] };
    session.caughtFamilies = [SpeciesId.CYNDAQUIL, SpeciesId.TREECKO];
    const entry = { routeNodeId: "route-1", familyId: SpeciesId.RIOLU, speciesId: SpeciesId.RIOLU, caught: true };
    session.routeCatchLedger = [
      entry,
      { ...entry, familyId: SpeciesId.GASTLY, speciesId: SpeciesId.GASTLY, isPartners: true },
      { ...entry, familyId: SpeciesId.ABRA, speciesId: SpeciesId.ABRA, caught: false },
    ];
    const [friend, newcomer] = [system(), system()];
    expect(addSpoils(friend, getSpoils(session, "run"))).toEqual([
      { kind: "caught", speciesIds: [SpeciesId.RIOLU, SpeciesId.GASTLY] },
    ]);
    expect(addSpoils(friend, getSpoils(session, "run"))).toEqual([]);

    noteCoopWin(session, [SpeciesId.LUCARIO, SpeciesId.SCEPTILE]);
    for (const player of [friend, newcomer]) {
      addSpoils(player, getSpoils(session, "run"));
      expect(player.caughtStarters).toEqual([SpeciesId.RIOLU, SpeciesId.GASTLY]);
      expect(player.winners).toEqual([SpeciesId.RIOLU, SpeciesId.TREECKO]);
      expect(player.hiddenAbilityUnlocks).toEqual([SpeciesId.TREECKO]);
      expect(addSpoils(player, getSpoils(session, "run"))).toEqual([]);
    }
  });

  it("tells the friend's browser about a catch", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    noteRoom(session);
    const entry = { routeNodeId: "route-1", familyId: SpeciesId.RIOLU, speciesId: SpeciesId.RIOLU, caught: true };
    session.routeCatchLedger.push(entry);
    await vi.waitFor(() => expect(guest!.news).toEqual([{ kind: "caught", speciesIds: [SpeciesId.RIOLU] }]), {
      timeout: 3000,
    });
    expect(game.scene.gameData.pokelocke.caughtStarters).toContain(SpeciesId.RIOLU);
  });

  it("tells the friend at once that the room is closed, and how to get back", async () => {
    await start(() => null);
    const host = getCoopHost()!;
    await vi.waitFor(() => expect(guest!.connection).toBe("here"));
    expect(getLastFriend()).toEqual({ code: "ABC234", mode: "coop" });
    host.close();
    await vi.waitFor(() => expect(guest!.connection).toBe("away"));
    expect(guest!.asks).toEqual([]);
    expect(guest!.notice).toMatch(/isn't in the room/);
    // The same page can open the room again, as it does when the run is loaded.
    const again = startHosting("ABC234", room.openLink, "coop");
    await vi.waitFor(() => expect([again.connection, guest!.connection]).toEqual(["here", "here"]), { timeout: 6000 });
    again.isRunOver = true;
    again.close();
    await vi.waitFor(() => expect(guest!.notice).toMatch(/run is over/));
    expect(getLastFriend()).toBeNull();
  });

  it("asks again if a question got lost", async () => {
    await start(() => null);
    await vi.waitFor(() => expect(guest!.asks).toHaveLength(1));
    const [{ id }] = guest!.asks;
    guest!.asks = [];
    await vi.waitFor(() => expect(guest!.asks.map(ask => ask.id)).toEqual([id]), { timeout: 8000 });
  });

  it("does not take a friend who has left for somebody who is there", async () => {
    await start(() => null);
    const host = getCoopHost()!;
    const { onMessage } = room.members.get("host")!;
    onMessage({ t: "bye" }, "guest");
    onMessage({ t: "ping" }, "guest");
    expect(host.connection).toBe("away");
    onMessage({ t: "hello", version: 1 }, "guest");
    expect(host.connection).toBe("here");
  });

  it("still has both friends side by side after a run was loaded", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    session.progress.inPrep = false;
    const isDouble = () => game.scene["getNewBattleProps"](game.scene.gameData.getSessionSaveData()).double;
    expect(isDouble()).toBe(true);
    // Everybody is on their own in a duel.
    peekPreviousPokelockeBattle(session)!.step.duel = "own";
    expect(isDouble()).toBe(false);
  });

  it("never decides for a friend who left", async () => {
    await start(() => null);
    guest!.close();
    await vi.waitFor(() => expect(getCoopHost()!.isGuestHere).toBe(false));
    expect(isUpToFriend(game.scene.getPlayerParty()[1])).toBe(true);
    let answer: number | null | undefined;
    const question = { speaker: "Somebody", sprites: [], text: "Well?", options: [{ label: "Yes" }, { label: "No" }] };
    void getCoopHost()!
      .askQuestion(question)()
      .then(index => (answer = index));
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(answer).toBeUndefined();
    guest = new PvpGuest(
      "ABC234",
      () => {
        const ask = guest!.asks.find(entry => entry.question);
        if (ask) {
          guest!.choose(ask, { kind: "answer", index: 1 });
        }
      },
      null,
      room.openLink,
    );
    await vi.waitFor(() => expect(answer).toBe(1), { timeout: 3000 });
  });

  it("pays for a favor together", async () => {
    const { session } = await meetTogether([], []);
    game.scene.money = 1500;
    session.coop!.partnerMoney = 700;
    expect(payTogether(session, 2300)).toBe(false);
    expect(payTogether(session, 2000)).toBe(true);
    expect([game.scene.money, session.coop!.partnerMoney]).toEqual([200, 0]);
  });

  it("shares out what they found once both have confirmed", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    addFind(session, "potion", 3);
    addFind(session, "leftovers", 1);
    addFind(session, "muscle-band", 1);
    expect(session.bag.some(({ itemId }) => itemId === "leftovers")).toBe(false);
    const share = new LootShare(session);
    // A stack comes in two halves: two potions, one potion, and the held items.
    expect(share.getView("own").items.map(({ quantity }) => quantity)).toEqual([2, 1, 1, 1]);

    share.act("own", 2);
    share.act("partner", 2);
    expect(share.getView("partner").items[2]).toMatchObject({ isMine: true, isTheirs: true });
    share.act("own", null);
    share.act("partner", null);
    expect(share.isSettled(false)).toBe(false);
    share.act("own", 2);
    share.act("own", 3);
    share.act("own", null);
    expect(share.isSettled(false)).toBe(false);
    expect(share.isSettled(true)).toBe(true);
    // Any change calls for both to confirm again.
    share.act("partner", 0);
    expect(share.isSettled(true)).toBe(false);
    share.act("own", null);
    share.act("partner", null);
    expect(share.isSettled(false)).toBe(true);

    const [own, partners] = [session, asPartner(session)].map(side => getPokelockeBagQuantity(side, "potion"));
    share.dealOut();
    expect(getPokelockeBagQuantity(session, "muscle-band")).toBe(1);
    expect(getPokelockeBagQuantity(asPartner(session), "leftovers")).toBe(1);
    // Nobody asked for the single potion, and the friend already had more.
    expect(getPokelockeBagQuantity(session, "potion")).toBe(own + 1);
    expect(getPokelockeBagQuantity(asPartner(session), "potion")).toBe(partners + 2);
    expect(session.coop!.loot).toEqual([]);
  });

  it("only shares things out where a new stretch of road begins", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    const battles = getPokelockeBattleSequence(session.generatedPlan);
    const place = battles.findIndex(({ node }) => node.kind === PokelockeNodeKind.ROUTE);
    session.progress.nextBattleIndex = place;
    expect(isLootDue(session)).toBe(false);
    addFind(session, "potion", 1);
    expect(isLootDue(session)).toBe(true);
    session.progress.nextBattleIndex = place + 1;
    expect(isLootDue(session)).toBe(false);
  });

  it("never loses anything, however much there is", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    session.bag = [];
    const ids = TYPE_BOOSTER_ITEM_IDS.filter(itemId => itemId && getPokelockeItemDefinition(itemId)).slice(0, 18);
    for (const itemId of ids) {
      addFind(session, itemId!, 1);
    }
    new LootShare(session).dealOut();
    expect(session.coop!.loot).toHaveLength(ids.length - MAX_LOOT);
    expect(getAllBagItems(session)).toHaveLength(ids.length);
    expect(session.bag.length).toBe(session.coop!.partnerBag!.length);
  });

  it("puts items back into the bag of whoever they belong to", async () => {
    const { session, party, go } = await visitTown("Leftovers", "Gengar", "Give an item", "Muscle Band");
    const gengar = party[1];
    session.heldItemSlots = [{ pokemonId: gengar.id, itemId: "muscle-band" }];
    addPokelockeBagItem(asPartner(session), "leftovers", 1);
    await go();
    expect(session.heldItemSlots).toEqual([{ pokemonId: gengar.id, itemId: "leftovers" }]);
    expect(getPokelockeBagQuantity(asPartner(session), "muscle-band")).toBe(0);
    expect(getPokelockeBagQuantity(session, "muscle-band")).toBe(1);
    closePartnerTown();
  });

  it("lets the friend sell things for themselves", async () => {
    const { session, go } = await visitTown("Sell something", "Leftovers");
    addPokelockeBagItem(asPartner(session), "leftovers", 1);
    const { money } = game.scene;
    await go();
    expect(session.coop!.partnerMoney).toBe(getSellPrice("leftovers"));
    expect(game.scene.money).toBe(money);
    closePartnerTown();
  });

  it("lets the friend patch up both teams between battles", async () => {
    const { session, party } = await visitTown("Potion", "Snorlax", "Ready to head out");
    const [snorlax] = party;
    vi.spyOn(game.scene.phaseManager, "getCurrentPhase").mockReturnValue({
      phaseName: "PokelockeTransitionPhase",
    } as never);
    openPartnerKit(session);
    // There is nothing to do without anything in the bag.
    expect(isPartnerBusy()).toBe(false);
    addPokelockeBagItem(asPartner(session), "potion", 1);
    snorlax.hp = 1;
    openPartnerKit(session);
    expect(isPartnerBusy()).toBe(true);
    await vi.waitFor(() => expect(isPartnerBusy()).toBe(false));
    expect(snorlax.hp).toBeGreaterThan(1);
    expect(getPokelockeBagQuantity(asPartner(session), "potion")).toBe(0);
    closePartnerTown();
  });

  it("gives up potions from both bags for a favor", async () => {
    await start(() => null);
    const session = game.scene.pokelocke!;
    session.bag = [{ itemId: "super-potion", quantity: 1 }];
    session.coop!.partnerBag = [{ itemId: "super-potion", quantity: 1 }];
    expect(giveUpTogether(session, "super-potion", 3)).toBe(false);
    expect(countInAllBags(session, "super-potion")).toBe(2);
    expect(giveUpTogether(session, "super-potion", 2)).toBe(true);
    expect(countInAllBags(session, "super-potion")).toBe(0);
  });

  it("knows whether the friend is ready to leave town", async () => {
    const { session, go } = await visitTown("Ready to head out");
    await go();
    expect(session.coop!.isPartnerReady).toBe(true);
    expect(isPartnerBusy()).toBe(false);
    closePartnerTown();
    await vi.waitFor(() => expect(getMenu()).toBeUndefined());
    openPartnerTown(session);
    expect(isPartnerBusy()).toBe(true);
    closePartnerTown();
  });

  it("gives lone opponents a second Pokemon, the same one every time", () => {
    const create = () => {
      const session = createInitialPokelockeSessionData("second");
      const opponent = session.generatedPlan.nodes[0].steps[0].opponent!;
      opponent.team.splice(0, opponent.team.length - 1);
      const [ace] = opponent.team;
      addSecondOpponent(session, opponent);
      expect(opponent.team).toHaveLength(2);
      expect(opponent.team[1]).toBe(ace);
      addSecondOpponent(session, opponent);
      expect(opponent.team).toHaveLength(2);
      return opponent.team[0].speciesId;
    };
    expect(create()).toBe(create());
  });

  it("never lets a friend choose something that was not on offer", () => {
    const ask: BossAsk = { id: "1", slot: 1, moves: [], switches: [], starter: { taken: SpeciesId.BULBASAUR } };
    const pick = (speciesId: SpeciesId) => isLegalChoice(ask, { kind: "starter", speciesId, abilityIndex: 0 });
    expect(pick(SpeciesId.CHARMANDER)).toBe(true);
    expect(pick(SpeciesId.BULBASAUR)).toBe(false);
    expect(pick(SpeciesId.CHARIZARD)).toBe(false);
    expect(isLegalChoice(ask, { kind: "ball", ball: PokeballType.MASTER_BALL })).toBe(false);
  });
});
