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
import { addSecondOpponent } from "#pokelocke/coop/opponents";
import { getBattleOrder, getReplacements, hasCoopRoom, isPartners } from "#pokelocke/coop/owners";
import { addPokelockeBagItem } from "#pokelocke/items/bag";
import { isLegalChoice } from "#pokelocke/pvp/boss-options";
import { PvpGuest } from "#pokelocke/pvp/guest";
import type { OpenLink, PvpListener } from "#pokelocke/pvp/link";
import type { BossAsk, BossChoice, PvpMessage } from "#pokelocke/pvp/protocol";
import { startHosting, stopHosting } from "#pokelocke/pvp/rooms";
import { canThrowBallOnCurrentPokelockeRoute } from "#pokelocke/run/route-catch-ledger";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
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
      close: () => members.delete(role),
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
    }
    const party = scene.getPlayerParty();
    session.coop = { partnerIds: [party[1].id, party[3].id] };
    const host = startHosting("ABC234", room.openLink, "coop");
    const answer = () => {
      const ask = guest?.asks[0];
      const choice = ask && decide(ask);
      if (choice) {
        guest!.choose(ask, choice);
      }
    };
    guest = new PvpGuest("ABC234", answer, null, room.openLink);
    await vi.waitFor(() => expect(host.isGuestHere).toBe(true));
    host.beginTurn();
  }

  const partner = BattlerIndex.PLAYER_2;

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
