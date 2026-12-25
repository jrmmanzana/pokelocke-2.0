/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getGameMode } from "#app/game-mode";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { GameModes } from "#enums/game-modes";
import { HitResult } from "#enums/hit-result";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { PvpGuest } from "#pokelocke/pvp/guest";
import { turnAround } from "#pokelocke/pvp/host";
import { cleanRoomCode, createRoomCode, type OpenLink, type PvpListener, pack, unpack } from "#pokelocke/pvp/link";
import type { BossAsk, BossChoice, PvpMessage } from "#pokelocke/pvp/protocol";
import { startHosting, stopHosting } from "#pokelocke/pvp/rooms";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../../../api/room.js";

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

describe("Pokelocke PvP", () => {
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
      .battleStyle("single")
      .battleType(BattleType.TRAINER)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .startingLevel(50)
      .enemyLevel(50)
      .moveset([MoveId.SPLASH, MoveId.TACKLE, MoveId.U_TURN])
      .enemySpecies(SpeciesId.CHANSEY)
      .enemyMoveset([MoveId.SPLASH, MoveId.GROWL, MoveId.HARDEN, MoveId.U_TURN]);
  });

  afterEach(() => {
    guest?.close();
    guest = null;
    stopHosting();
    vi.restoreAllMocks();
  });

  /** Start a battle in which `decide` plays the opponents. */
  async function start(decide: (ask: BossAsk) => BossChoice | null) {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GENGAR);
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    scene.pokelocke = createInitialPokelockeSessionData("pvp");
    scene.pokelocke.progress.nextBattleIndex = 1;
    // Enough of them to have a choice
    const party = scene.getEnemyParty();
    while (party.length < 4) {
      party.push(scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.BLISSEY), 50, party[0].trainerSlot));
    }
    const host = startHosting("ABC234", room.openLink);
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
    return host;
  }

  const pick = (index: number, targets: number[]): BossChoice => ({ kind: "move", index, targets });

  it("lets a friend choose the move of an opponent", async () => {
    await start(({ moves }) => pick(2, moves[2].targets[0]));
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(game.field.getEnemyPokemon()).toHaveUsedMove(MoveId.HARDEN);
  });

  it("lets a friend switch, and choose who comes in for a fainted Pokemon", async () => {
    let wanted = 0;
    await start(ask => {
      wanted = ask.switches.at(-1)!;
      return { kind: "switch", pokemonId: wanted };
    });
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    expect(game.field.getEnemyPokemon().id).toBe(wanted);

    guest!.close();
    await game.toNextTurn();
    guest = new PvpGuest(
      "ABC234",
      () => {
        const [ask] = guest!.asks;
        if (ask?.moves.length === 0) {
          wanted = ask.switches.at(-1)!;
          guest!.choose(ask, { kind: "switch", pokemonId: wanted });
        } else if (ask) {
          guest!.choose(ask, pick(0, ask.moves[0].targets[0]));
        }
      },
      null,
      room.openLink,
    );
    game.move.select(MoveId.TACKLE);
    game.field.getEnemyPokemon().hp = 1;
    await game.toNextTurn();
    expect(game.field.getEnemyPokemon().id).toBe(wanted);
  });

  it("asks who comes in after U-turn", async () => {
    let wanted = 0;
    await start(ask => {
      if (ask.moves.length > 0) {
        return pick(3, ask.moves[3].targets[0]);
      }
      wanted = ask.switches.at(-1)!;
      return { kind: "switch", pokemonId: wanted };
    });
    game.move.select(MoveId.SPLASH);
    await game.toEndOfTurn();
    expect(wanted).not.toBe(0);
    expect(game.field.getEnemyPokemon().id).toBe(wanted);
  });

  it("ignores choices that are not on offer", async () => {
    await start(() => null);
    await vi.waitFor(() => expect(guest!.asks).toHaveLength(1));
    const [ask] = guest!.asks;
    const active = game.field.getEnemyPokemon();
    const host = room.members.get("host")!;
    for (const choice of [pick(7, [0]), pick(1, [2]), { kind: "switch", pokemonId: active.id } as const]) {
      host.onMessage({ t: "choice", id: ask.id, choice }, "guest");
      // The answer is thrown away, and the question comes again.
      expect(room.log.slice(-2)).toEqual([
        { t: "taken", id: ask.id },
        { t: "ask", ask },
      ]);
    }
    host.onMessage({ t: "choice", id: ask.id, choice: pick(1, ask.moves[1].targets[0]) }, "guest");
    expect(room.log.at(-1)).toEqual({ t: "taken", id: ask.id });
  });

  it("only tells the friend what they have seen", async () => {
    const host = await start(() => null);
    await vi.waitFor(() => expect(guest!.view).not.toBeNull());
    const snorlax = game.field.getPlayerPokemon();
    const messages = () => JSON.stringify(room.log);
    expect(guest!.view!.foes).toMatchObject([{ speciesId: SpeciesId.SNORLAX, movesShown: [], ability: null }]);
    expect(guest!.view!.own[0].moves).toHaveLength(4);
    expect(messages()).not.toContain("Gengar");
    expect(messages()).not.toContain(`${snorlax.id}`);
    expect(guest!.view!.foes[0]).not.toHaveProperty("hp");

    snorlax.waveData.movesShown.add(MoveId.TACKLE);
    host.tick();
    await vi.waitFor(() => expect(guest!.view!.foes[0].movesShown).toEqual([MoveId.TACKLE]));
  });

  it("waits for a friend who has left, and goes on with whoever comes in their place", async () => {
    const host = await start(() => null);
    const setMode = vi.spyOn(game.scene.ui, "setMode");
    guest!.close();
    await vi.waitFor(() => expect(host.isGuestHere).toBe(false));
    expect(host.isPlaying).toBe(true);
    game.move.select(MoveId.SPLASH);
    const turn = game.toNextTurn();
    const getLabels = () =>
      setMode.mock.calls.findLast(([mode]) => mode === UiMode.OPTION_SELECT)?.[1].options.map(({ label }) => label);
    await vi.waitFor(() => expect(getLabels()).toEqual(["Copy link", "Save and quit"]), { timeout: 3000 });
    expect(game.scene.currentBattle.turn).toBe(1);

    const answer = () => {
      const ask = guest!.asks[0];
      if (ask) {
        guest!.choose(ask, pick(2, ask.moves[2].targets[0]));
      }
    };
    guest = new PvpGuest("ABC234", answer, null, room.openLink);
    await turn;
    expect(game.field.getEnemyPokemon()).toHaveUsedMove(MoveId.HARDEN);
  });

  it("keeps a second friend out until the first one leaves", async () => {
    const host = await start(() => null);
    room.members.get("host")!.onMessage({ t: "hello", version: 1 }, "somebody");
    expect(room.log.at(-1)).toEqual({ t: "full" });
    room.members.get("host")!.onMessage({ t: "bye" }, "guest");
    expect(host.isGuestHere).toBe(false);
    room.members.get("host")!.onMessage({ t: "hello", version: 1 }, "somebody");
    expect(host.isGuestHere).toBe(true);
  });

  it("passes on battle messages, but not those that only concern the main player", async () => {
    const host = await start(() => null);
    const getPhase = vi.spyOn(game.scene.phaseManager, "getCurrentPhase");
    const show = (phaseName: string, text: string) => {
      getPhase.mockReturnValue({ phaseName } as ReturnType<typeof getPhase>);
      host.showText(text);
    };
    show("MessagePhase", "Foe Chansey used\nHarden!");
    show("CommandPhase", "What will Snorlax do?");
    show("ExpPhase", "Gengar gained 12 EXP. Points!");
    expect(room.log.filter(({ t }) => t === "text")).toEqual([{ t: "text", text: "Chansey used\nHarden!" }]);
  });

  it("tells the friend about every animation, without numbers that they should not know", async () => {
    await start(({ moves }) => pick(1, moves[1].targets[0]));
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    const cues = room.log.flatMap(message => (message.t === "cue" ? [message.cue] : []));
    expect(cues).toContainEqual({ kind: "move", move: MoveId.TACKLE, user: 0, target: 2, onSubstitute: false });
    expect(cues).toContainEqual({ kind: "move", move: MoveId.GROWL, user: 2, target: 0, onSubstitute: false });
    expect(cues).toContainEqual({ kind: "stats", target: 0, isUp: false });
    const hit = cues.find(({ kind }) => kind === "hit");
    expect(hit).toEqual({ kind: "hit", target: 2, result: expect.any(Number), isFlashing: true });
  });

  it("shows one thing after the other, and a spread move all at once", async () => {
    const log: string[] = [];
    const finish: (() => void)[] = [];
    const show = (name: string) => {
      log.push(name);
      return new Promise<void>(resolve => finish.push(resolve));
    };
    guest = new PvpGuest(
      "ABC234",
      () => {},
      {
        battle: () => show("battle"),
        cues: cues => show(cues.map(cue => `${cue.kind}${"target" in cue ? cue.target : ""}`).join("+")),
        text: text => show(text),
        clear: () => log.push("clear"),
      },
      room.openLink,
    );
    const tell = (message: PvpMessage) => room.members.get("guest")!.onMessage(message, "host");
    const move = { kind: "move", move: MoveId.EARTHQUAKE, user: 0, onSubstitute: false } as const;
    tell({ t: "text", text: "Used Earthquake" });
    tell({ t: "cue", cue: { ...move, target: 2 } });
    tell({ t: "cue", cue: { ...move, target: 3 } });
    tell({ t: "cue", cue: { kind: "hit", target: 2, result: HitResult.EFFECTIVE, isFlashing: true } });
    tell({ t: "ask", ask: { id: "1", slot: 0, moves: [], switches: [1, 2] } });
    const seen: number[] = [];
    while (finish.length > 0) {
      seen.push(guest.asks.length);
      finish.shift()!();
      await new Promise(resolve => setTimeout(resolve));
    }
    expect(log).toEqual(["Used Earthquake", "move2+move3", "hit2"]);
    // The next decision has to wait until everything has been seen.
    expect(seen).toEqual([0, 0, 0]);
    expect(guest.asks).toHaveLength(1);
  });

  it("swaps whose Pokemon are called foes", async () => {
    await start(() => null);
    expect(turnAround("Foe Chansey used\nTackle!")).toBe("Chansey used\nTackle!");
    expect(turnAround("Snorlax used\nTackle!")).toBe("Foe Snorlax used\nTackle!");
    expect(turnAround("Go! Snorlax!")).toBe("Your friend sent out Snorlax!");
  });
});

describe("Pokelocke rooms", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("have codes that survive being typed", () => {
    const code = createRoomCode();
    expect(cleanRoomCode(` ${code.toLowerCase().slice(0, 3)}-${code.slice(3)} `)).toBe(code);
    expect(cleanRoomCode("ABC")).toBeNull();
    expect(cleanRoomCode(null)).toBeNull();
  });

  it("pass messages on through the relay as they are", async () => {
    vi.stubEnv("KV_REST_API_URL", "https://redis.example");
    vi.stubEnv("KV_REST_API_TOKEN", "secret");
    const published: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, { body }: { body?: string }) => {
        if (url.includes("/publish/")) {
          published.push(body!);
          return Response.json({ result: 1 });
        }
        const text = `data: subscribe,pokelocke-room-ABC234,1\n\ndata: message,pokelocke-room-ABC234,${published[0]}\n\n`;
        // Cut in the middle of a line, as can happen on the way
        const parts = [text.slice(0, 60), text.slice(60)].map(part => new TextEncoder().encode(part));
        return new Response(
          new ReadableStream({
            start(controller) {
              for (const part of parts) {
                controller.enqueue(part);
              }
              controller.close();
            },
          }),
        );
      }),
    );
    const envelope = {
      from: "host",
      to: null,
      messages: [{ t: "text", text: "Flabébé, \n“hi”, ♀" } satisfies PvpMessage],
    };
    const url = "https://game.example/api/room?code=ABC234";
    const sent = await POST(new Request(url, { method: "POST", body: pack(envelope) }));
    expect(sent.status).toBe(204);
    const events = await (await GET(new Request(url))).text();
    const [data] = [...events.matchAll(/^data: (.*)$/gm)].map(match => match[1]);
    expect(unpack(data)).toEqual(envelope);
    expect(events).not.toContain("subscribe");
  });

  it("refuse anything that is not a message", async () => {
    const post = (code: string, body: string) =>
      POST(new Request(`https://game.example/api/room?code=${code}`, { method: "POST", body }));
    expect((await post("ABC234", "a,b\nc")).status).toBe(400);
    expect((await post("../x", "abcd")).status).toBe(400);
  });
});
