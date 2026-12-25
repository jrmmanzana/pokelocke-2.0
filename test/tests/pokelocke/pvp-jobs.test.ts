/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getGameMode } from "#app/game-mode";
import { allAbilities, allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { GameModes } from "#enums/game-modes";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { isMoveAllowed } from "#pokelocke/content/competitive-sets";
import { getFinalForm } from "#pokelocke/content/species-pools";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import {
  finishJob,
  getBossPlayerData,
  getEditedMoves,
  isLegalWork,
  isMainPlayerBusy,
  noteSeenPokemon,
  type OpenJob,
  openDueJob,
} from "#pokelocke/pvp/boss-jobs";
import { JobDesk } from "#pokelocke/pvp/job-desk";
import type { BossJob, BossWork, HostMessage } from "#pokelocke/pvp/protocol";
import { createPlannedEnemy } from "#pokelocke/run/battle-setup";
import { describeOpposition } from "#pokelocke/run/opposition-report";
import { HAZARD_BADGES, HAZARDS } from "#pokelocke/run/playstyles";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence, isTownDue, isWildStep } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke PvP - between battles", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
  });

  function startRun(seed: string): PokelockeSessionData {
    const session = createInitialPokelockeSessionData(seed);
    game.scene.pokelocke = session;
    // Every run begins with this, and some abilities look at the battle.
    game.scene.startPokelockePrep();
    return session;
  }

  function createDesk(sent: HostMessage[]): JobDesk {
    const desk: JobDesk = new JobDesk(
      message => sent.push(message),
      async isDone => {
        while (!isDone()) {
          desk.tick();
        }
      },
    );
    return desk;
  }

  /** Go through a whole run, and do every job as soon as it is due. */
  function playRun(session: PokelockeSessionData, decide: (open: OpenJob) => BossWork): BossJob[] {
    const jobs: BossJob[] = [];
    const work = () => {
      for (let open = openDueJob(session); open; open = openDueJob(session)) {
        open.work = decide(open);
        expect(isLegalWork(open.job, open.work)).toBe(true);
        jobs.push(open.job);
        finishJob(session, open);
      }
    };
    const { progress } = session;
    for (const battle of getPokelockeBattleSequence(session.generatedPlan)) {
      work();
      if (isTownDue(session)) {
        progress.visitedTownNodeIds.push(battle.node.id);
      }
      progress.nextBattleIndex++;
      work();
      progress.settledBattleIndex = progress.nextBattleIndex;
      if (battle.endsNode && battle.node.badgeNumber) {
        session.badges = battle.node.badgeNumber;
      }
    }
    return jobs;
  }

  const getBattle = (session: PokelockeSessionData, kind: PokelockeNodeKind, badge?: number) =>
    getPokelockeBattleSequence(session.generatedPlan).findLast(
      ({ node }) => node.kind === kind && node.badgeNumber === badge,
    )!;

  it("can judge Payback with Technician before anybody has had a turn", () => {
    startRun("payback");
    const [user, target] = [1, 2].map(() => game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.PERSIAN), 20, 1));
    vi.spyOn(user, "getAbility").mockReturnValue(allAbilities[AbilityId.TECHNICIAN]);
    Object.assign(game.scene.currentBattle ?? {}, { turnCommands: undefined });
    expect(allMoves[MoveId.PAYBACK].calculateBattlePower(user, target)).toBeGreaterThanOrEqual(50);
  });

  it.each(["one", "two", "three"])("has fair drafts all the way through run %s", seed => {
    const session = startRun(seed);
    const sizes = [1, 2, 3, 4, 5, 6, 7, 8].map(
      badge => getBattle(session, PokelockeNodeKind.GYM, badge).step.opponent!.team.length,
    );
    let turn = 0;
    const jobs = playRun(session, ({ job, work }) => {
      const all = job.kind === "draft" ? job.options : job.kind === "item" ? [job.member] : job.members;
      for (const view of all) {
        const enemy = game.scene.addEnemyPokemon(getPokemonSpecies(view.speciesId), view.level, 1);
        enemy.formIndex = view.formIndex;
        const everyMove = [...view.moves, ...view.learnable];
        for (const moveId of everyMove) {
          expect(isMoveAllowed(enemy, moveId), `${view.name}: ${allMoves[moveId].name}`).toBe(true);
        }
        const [, badge] = /^gym-(\d)/.exec(job.id) ?? [];
        if (badge && +badge <= HAZARD_BADGES) {
          expect(
            everyMove.filter(moveId => HAZARDS.includes(moveId)),
            `${job.id} ${view.name}`,
          ).toEqual([]);
        }
        expect(view.moves.some(moveId => allMoves[moveId].category !== MoveCategory.STATUS)).toBe(true);
        enemy.destroy();
      }
      if (job.kind === "draft") {
        expect(new Set(job.options.map(({ speciesId }) => speciesId)).size).toBe(3);
        if (job.type !== null) {
          for (const { speciesId } of job.options) {
            // Onix is at home in a Steel gym, because of what it becomes.
            const root = getPokemonSpecies(speciesId).getRootSpeciesId();
            const family = [getPokemonSpecies(root), getFinalForm(root)];
            expect(
              family.some(species => species.isOfType(job.type!)),
              family[0].name,
            ).toBe(true);
          }
        }
        return { kind: "draft", index: turn++ % 3 };
      }
      if (job.kind === "item") {
        expect(job.options.length).toBeGreaterThan(1);
        expect(new Set(job.options).size).toBe(job.options.length);
        expect(job.options.every(itemId => getPokelockeItemDefinition(itemId))).toBe(true);
        return { kind: "item", index: job.options.length - 1 };
      }
      return work;
    });

    expect(jobs.filter(job => job.kind === "draft" && job.team === "champion")).toHaveLength(8);
    expect(jobs.filter(job => job.kind === "prep" && job.team === "gym")).toHaveLength(8);
    expect(jobs.at(-1)).toMatchObject({ kind: "prep", team: "champion", size: 6 });
    // Whatever was not picked never comes back for the same team.
    const offered = getBossPlayerData(session).offered.champion;
    expect(new Set(offered).size).toBe(offered.length);

    // The teams stay as big as the main player was told, and everybody on them is settled.
    [1, 2, 3, 4, 5, 6, 7, 8].forEach((badge, index) => {
      const { team } = getBattle(session, PokelockeNodeKind.GYM, badge).step.opponent!;
      expect(team).toHaveLength(sizes[index]);
      expect(new Set(team.map(({ speciesId }) => speciesId)).size).toBe(team.length);
      expect(team.every(({ set }) => set)).toBe(true);
      // The town would announce the theme of a team that is no longer there.
      expect(describeOpposition(getBattle(session, PokelockeNodeKind.GYM, badge).node)).not.toContain("Famous");
    });
    const champion = getBattle(session, PokelockeNodeKind.CHAMPION).step.opponent!.team;
    expect(champion).toHaveLength(6);
    expect(champion.filter(({ teraType }) => teraType !== undefined)).toHaveLength(1);
    expect(Math.max(...champion.map(({ level }) => level))).toBe(70);
  });

  it("brings exactly what the friend prepared into battle", () => {
    const session = startRun("prepared");
    let edited = "";
    playRun(session, ({ job, work }) => {
      if (job.kind !== "prep" || work.kind !== "prep" || job.id !== "gym-5-prep") {
        return work;
      }
      const member = 1;
      const { moves, learnable } = job.members[member];
      const attacks = learnable.filter(id => !moves.includes(id) && allMoves[id].category !== MoveCategory.STATUS);
      // There is no limit to how many of them can change.
      const edits = moves.map((_, slot) => ({ member, slot, moveId: attacks[slot] }));
      const order = [member, ...work.order.filter(index => index !== member)];
      edited = getEditedMoves(job.members[member], member, edits).join();
      return { kind: "prep", order, edits };
    });
    const lead = createPlannedEnemy(getBattle(session, PokelockeNodeKind.GYM, 5), 0);
    expect(lead.moveset.map(({ moveId }) => moveId).join()).toBe(edited);
  });

  it("does not accept more than the rules allow", () => {
    const session = startRun("rules");
    const jobs = playRun(session, ({ work }) => work);
    const prep = jobs.find(job => job.kind === "prep")!;
    const { moves, learnable } = prep.members[0];
    const splash = MoveId.SPLASH;
    expect(learnable).not.toContain(splash);
    const order = prep.members.map((_, index) => index);
    expect(isLegalWork(prep, { kind: "prep", order, edits: [] })).toBe(true);
    expect(isLegalWork(prep, { kind: "prep", order: order.slice(1), edits: [] })).toBe(false);
    expect(isLegalWork(prep, { kind: "prep", order, edits: [{ member: 0, slot: 0, moveId: splash }] })).toBe(false);
    // Nobody can know a move twice, or be left without an attack.
    expect(isLegalWork(prep, { kind: "prep", order, edits: [{ member: 0, slot: 0, moveId: moves[1] }] })).toBe(false);
    const status = learnable.filter(id => allMoves[id].category === MoveCategory.STATUS);
    const edits = status.slice(0, 4).map((moveId, slot) => ({ member: 0, slot, moveId }));
    expect(edits).toHaveLength(4);
    expect(isLegalWork(prep, { kind: "prep", order, edits })).toBe(false);
    expect(isLegalWork(prep, { kind: "draft", index: 0 })).toBe(false);
  });

  it("offers an item only while the main player is still busy, and lets moves change until the battle", () => {
    const session = startRun("spare time");
    const battles = getPokelockeBattleSequence(session.generatedPlan);
    const wild = battles.findIndex(isWildStep);
    session.progress.nextBattleIndex = wild + 1;
    session.progress.settledBattleIndex = wild;
    session.progress.visitedTownNodeIds.push(battles[wild].node.id);
    const sent: HostMessage[] = [];
    const desk = createDesk(sent);
    const getJob = () => sent.findLast(message => message.t === "job")!.job;
    const getRosters = () => sent.findLast(message => message.t === "rosters")!.rosters;
    const { team } = getBattle(session, PokelockeNodeKind.GYM, 1).step.opponent!;
    desk.tick();
    expect(getRosters()).toEqual([]);
    desk.receive(getJob().id, { kind: "draft", index: 1 }, true);
    desk.tick();
    const job = getJob();
    expect(job).toMatchObject({ kind: "item", team: "gym" });
    desk.receive(job.id, { kind: "item", index: 1 }, true);
    expect(team.at(-1)!.heldItemId).toBe(job.kind === "item" && job.options[1]);

    desk.tick();
    const [{ members }] = getRosters();
    const [{ speciesId, moves, learnable }] = members;
    expect(speciesId).toBe(team.at(-1)!.set!.speciesId);
    const attack = learnable.find(id => !moves.includes(id) && allMoves[id].category !== MoveCategory.STATUS)!;
    const wanted = [attack, ...moves.slice(1)];
    desk.changeMoves({ t: "moves", team: "gym", speciesId, moves: wanted });
    expect(team.at(-1)!.set!.moves).toEqual(wanted);
    expect(getRosters()[0].members[0].moves).toEqual(wanted);
    desk.changeMoves({ t: "moves", team: "gym", speciesId, moves: [MoveId.SPLASH, ...moves.slice(1)] });
    expect(team.at(-1)!.set!.moves).toEqual(wanted);

    // Once the leader is in battle, the team is somebody else's business.
    session.progress.nextBattleIndex = battles.findLastIndex(({ node }) => node.badgeNumber === 1) + 1;
    desk.changeMoves({ t: "moves", team: "gym", speciesId, moves });
    expect(team.at(-1)!.set!.moves).toEqual(wanted);

    // Whoever picks late does not get to pick an item as well.
    const other = startRun("no time");
    other.progress.nextBattleIndex = wild + 1;
    other.progress.settledBattleIndex = wild + 1;
    other.progress.visitedTownNodeIds.push(battles[wild].node.id);
    const open = openDueJob(other)!;
    expect(open.job.kind).toBe("draft");
    finishJob(other, open);
    expect(openDueJob(other)?.job.kind).not.toBe("item");
  });

  it("only hurries the friend once the main player is done, and then does not wait forever", async () => {
    const session = startRun("clock");
    const sent: HostMessage[] = [];
    const desk = createDesk(sent);
    const battles = getPokelockeBattleSequence(session.generatedPlan);
    const wild = battles.findIndex(isWildStep);
    session.progress.nextBattleIndex = wild + 1;
    session.progress.settledBattleIndex = wild;
    session.progress.visitedTownNodeIds.push(battles[wild].node.id);
    desk.tick();
    desk.tick();
    const { job } = sent.find(message => message.t === "job")!;
    expect(job).toMatchObject({ kind: "draft", team: "gym" });
    expect(sent.some(({ t }) => t === "clock")).toBe(false);

    session.progress.settledBattleIndex = wild + 1;
    desk.tick();
    expect(sent.at(-1)).toMatchObject({ t: "clock", id: job.id, seconds: 10 });
    desk.receive(job.id, { kind: "draft", index: 2 }, false);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 14_000);
    await desk.waitUntilDone();
    vi.restoreAllMocks();
    // What was highlighted when time ran out
    const team = getBattle(session, PokelockeNodeKind.GYM, 1).step.opponent!.team;
    expect(job.kind === "draft" && job.options[2].speciesId).toBe(team.at(-1)!.set!.speciesId);
  });

  it("does not offer anything for the town while the battle before it goes on", () => {
    const session = startRun("town");
    const battles = getPokelockeBattleSequence(session.generatedPlan);
    const last = battles.findIndex(({ node, endsNode }) => node.badgeNumber === 1 && endsNode);
    session.progress.nextBattleIndex = last + 1;
    session.progress.settledBattleIndex = last;
    expect(openDueJob(session)).toBeNull();
    session.progress.settledBattleIndex = last + 1;
    const open = openDueJob(session)!;
    expect(open.job).toMatchObject({ kind: "draft", team: "champion" });
    expect(isMainPlayerBusy(session, open)).toBe(true);
  });

  it("writes down what a battle has shown, and nothing else", async () => {
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.GENGAR);
    const session = startRun("notes");
    noteSeenPokemon(session, "Gym 1");
    noteSeenPokemon(session, "Gym 1");
    const { seen } = getBossPlayerData(session);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ speciesId: SpeciesId.SNORLAX, moves: [], ability: null, place: "Gym 1" });
  });
});
