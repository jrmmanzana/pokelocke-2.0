/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getGameMode } from "#app/game-mode";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { PokelockeTownPhase } from "#phases/pokelocke-town-phase";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { PvpGuest } from "#pokelocke/pvp/guest";
import { getLastFriend } from "#pokelocke/pvp/last-room";
import type { OpenLink, PvpListener } from "#pokelocke/pvp/link";
import type { PvpMessage } from "#pokelocke/pvp/protocol";
import { getRoomStatus } from "#pokelocke/pvp/room-status";
import { closeRoom, noteRoom, resumeWatching, startHosting, stopHosting } from "#pokelocke/pvp/rooms";
import { isDifferent } from "#pokelocke/pvp/screen-camera";
import { MAX_WATCHERS, type WatchHost } from "#pokelocke/pvp/watch-host";
import { canBeWatched, getWatchHost, stopWatching } from "#pokelocke/pvp/watching";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getRunMode } from "#pokelocke/run/run-mode";
import { TownScreen } from "#pokelocke/ui/town-screen";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** A room without a network, for any number of people. */
function createRoom() {
  const members = new Map<string, PvpListener>();
  const log: { message: PvpMessage; from: string }[] = [];
  let count = 0;
  const openLink: OpenLink = (_code, role, listener) => {
    const self = `${role}-${count++}`;
    members.set(self, listener);
    queueMicrotask(listener.onOpen);
    return {
      isOpen: true,
      send(message, to = null) {
        log.push({ message, from: self });
        queueMicrotask(() => {
          for (const [name, member] of members) {
            if (name !== self && (to === null || to === name)) {
              member.onMessage(JSON.parse(JSON.stringify(message)), self);
            }
          }
        });
      },
      close(farewell) {
        if (farewell) {
          this.send(farewell);
        }
        members.delete(self);
      },
    };
  };
  return { openLink, log };
}

describe("Pokelocke spectators", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let room: ReturnType<typeof createRoom>;
  let guests: PvpGuest[];

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    room = createRoom();
    guests = [];
    localStorage.removeItem("pokelocke_last_friend");
    game.override
      .battleStyle("single")
      .battleType(BattleType.TRAINER)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.SPLASH, MoveId.TACKLE])
      .enemySpecies(SpeciesId.CHANSEY)
      .enemyMoveset(MoveId.SPLASH);
  });

  afterEach(() => {
    for (const guest of guests) {
      guest.close();
    }
    stopHosting();
    vi.restoreAllMocks();
  });

  function join(): PvpGuest {
    const guest = new PvpGuest("ABC234", () => {}, null, room.openLink);
    guests.push(guest);
    return guest;
  }

  async function start(watchers: number): Promise<WatchHost> {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GENGAR);
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    scene.pokelocke = createInitialPokelockeSessionData("watch");
    scene.pokelocke.progress.nextBattleIndex = 1;
    const host = startHosting("ABC234", room.openLink, "watch") as WatchHost;
    for (let index = 0; index < watchers; index++) {
      join();
    }
    await vi.waitFor(() => expect(host.countWatchers()).toBe(Math.min(watchers, MAX_WATCHERS)));
    return host;
  }

  it("shows the battle to everybody from the side of the player, without asking them anything", async () => {
    await start(2);
    await vi.waitFor(() => expect(guests.every(({ view }) => view)).toBe(true));
    for (const { view, mode } of guests) {
      expect(mode).toBe("watch");
      expect(view?.own.map(({ speciesId }) => speciesId)).toEqual([SpeciesId.SNORLAX, SpeciesId.GENGAR]);
      expect(view?.own.some(({ isAllys }) => isAllys)).toBe(false);
      expect(view?.foes[0].speciesId).toBe(SpeciesId.CHANSEY);
      // Only what the battle has shown so far
      expect(view?.foes[0]).toMatchObject({ movesShown: [], ability: null });
    }
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    expect(room.log.filter(({ message }) => message.t === "ask")).toEqual([]);
    expect(room.log.some(({ message }) => message.t === "cue" && message.cue.kind === "move")).toBe(true);
    expect(guests.every(({ asks }) => asks.length === 0)).toBe(true);
  });

  it("never makes the player wait, whoever comes or goes", async () => {
    const host = await start(1);
    guests[0].close();
    await vi.waitFor(() => expect(host.countWatchers()).toBe(0));
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    await host.finishWork();
    expect(host.isWaiting).toBe(false);
    join();
    await vi.waitFor(() => expect(host.countWatchers()).toBe(1));
    await vi.waitFor(() => expect(guests[1].view).not.toBeNull());
  });

  it("does not let anybody who watches do anything", async () => {
    const host = await start(1);
    const { hp } = game.field.getEnemyPokemon();
    guests[0].choose({ id: "made-up", slot: 0, moves: [], switches: [] }, { kind: "move", index: 0, targets: [] });
    await vi.waitFor(() => expect(room.log.some(({ message }) => message.t === "choice")).toBe(true));
    expect(game.field.getEnemyPokemon().hp).toBe(hp);
    expect(host.isPlaying).toBe(false);
  });

  it("has room for a few of them", async () => {
    await start(MAX_WATCHERS + 1);
    await vi.waitFor(() => expect(guests.filter(({ problem }) => problem)).toHaveLength(1));
    guests[0].close();
    guests.splice(0, 1);
    await vi.waitFor(() => expect(guests.filter(({ problem }) => problem)).toHaveLength(0), { timeout: 8000 });
  });

  it("shows the screen of the player outside of battle, and the battle once it begins", async () => {
    const host = await start(1);
    const [guest] = guests;
    const { progress } = game.scene.pokelocke!;
    progress.settledBattleIndex = progress.nextBattleIndex;
    // There is nothing to take a picture of without a real screen.
    vi.spyOn(host["camera"], "take").mockResolvedValue({ data: "data:image/webp;base64,AAAA" });
    host.tick();
    await vi.waitFor(() => expect(guest.picture?.data).toBe("data:image/webp;base64,AAAA"));
    expect(guest.view).toBeNull();

    progress.settledBattleIndex = progress.nextBattleIndex - 1;
    host.tick();
    await vi.waitFor(() => expect(guest.view).not.toBeNull());
    expect(guest.picture).toBeNull();
  });

  it("leaves the run as it is: one for a single player", async () => {
    await start(1);
    const session = game.scene.pokelocke!;
    noteRoom(session);
    expect(session.room).toBeUndefined();
    expect(getRunMode(session)).toBe("solo");
    // Nobody who only watched has a run to go back to.
    expect(getLastFriend()).toBeNull();
    expect(getRoomStatus()).toMatchObject({ code: "ABC234", watchers: 1 });
  });

  it("is only for runs of a single player, and can be stopped", async () => {
    await start(1);
    expect(canBeWatched()).toBe(true);
    stopWatching();
    expect(getPvpHost()).toBeNull();
    await vi.waitFor(() => expect(guests[0].isHostHere).toBe(false));
    expect(guests[0].notice).toContain("isn't sharing");
    expect(canBeWatched()).toBe(true);

    startHosting("ABC234", room.openLink, "coop");
    expect(canBeWatched()).toBe(false);
    stopHosting();
    game.scene.pokelocke!.room = { code: "ABC234", mode: "boss" };
    expect(canBeWatched()).toBe(false);
  });

  it("goes on after the player was at the title, but does not mix up the two kinds of rooms", async () => {
    vi.stubGlobal(
      "EventSource",
      class {
        close() {}
      },
    );
    await start(0);
    closeRoom();
    resumeWatching();
    expect(getWatchHost()?.code).toBe("ABC234");
    const coop = startHosting(undefined, room.openLink, "coop");
    expect(coop.code).not.toBe("ABC234");
    closeRoom();
    resumeWatching();
    expect(getPvpHost()).toBeNull();
    vi.unstubAllGlobals();
  });

  it("can be started from the menu in town, also right after a battle against a trainer", async () => {
    await start(0);
    stopHosting();
    const { scene } = game;
    // This is how such a battle leaves it.
    scene.disableMenu = true;
    vi.spyOn(scene.gameData, "saveAll").mockResolvedValue(true);
    // Nothing can be drawn without a real screen.
    const ask = vi.spyOn(TownScreen.prototype, "ask").mockReturnValue(new Promise(() => {}));
    const town = new PokelockeTownPhase("square");
    town.start();
    await vi.waitFor(() => expect(ask).toHaveBeenCalled());
    expect(scene.disableMenu).toBe(false);
    expect(canBeWatched()).toBe(true);
  });

  it("only takes a new picture if more than a detail has changed", () => {
    const before = new Uint8ClampedArray(64 * 36 * 4);
    const after = before.slice();
    expect(isDifferent(null, after)).toBe(true);
    after.fill(200, 0, 5 * 4);
    expect(isDifferent(before, after)).toBe(false);
    after.fill(200, 0, 40 * 4);
    expect(isDifferent(before, after)).toBe(true);
  });
});
