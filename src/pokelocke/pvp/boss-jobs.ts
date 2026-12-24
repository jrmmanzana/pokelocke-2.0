/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import {
  getChampionPool,
  getGymPool,
  type PreparedMember,
  pickDraftItem,
  pickDraftSpecies,
  prepareMember,
} from "#pokelocke/pvp/boss-team";
import type { BossJob, BossWork, MemberView, NoteView, RunView, TeamView } from "#pokelocke/pvp/protocol";
import { PokelockeNodeKind, type PokelockeNodePlan, type PokelockeTeamMember } from "#pokelocke/run/run-node";
import {
  getPokelockeBattleSequence,
  isTownDue,
  isWildStep,
  type PokelockeBattlePlan,
  peekNextPokelockeBattle,
  peekPreviousPokelockeBattle,
} from "#pokelocke/run/run-progress";
import type { PokelockeBossPlayerData, PokelockeSessionData, SeenPokemon } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getTypeName } from "#pokelocke/ui/menu";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/**
 * Everything a friend who plays the bosses does between battles: drafts in the grass and after gyms,
 * and the last touches in the towns before gyms and before the League. See sections 2 to 4 of `pvp-plan.md`.
 */

/** How long the friend has once the main player is done, in seconds. */
const SECONDS = { draft: 10, gymPrep: 30, championPrep: 60 } as const;
const GYM_EDITS = 2;
const CHAMPION_EDITS = 3;
const CHAMPION_TEAM_SIZE = 6;
const GYMS = 8;

/** Something that the friend can do right now. */
interface DueJob {
  id: string;
  kind: "gymDraft" | "championDraft" | "gymPrep" | "championPrep";
  /** The battle that the team is for. */
  battle: PokelockeBattlePlan;
}

/** A job that has begun, with what stays on this side. */
export interface OpenJob {
  due: DueJob;
  job: BossJob;
  members: PreparedMember[];
  work: BossWork;
}

export function getBossPlayerData(session: PokelockeSessionData): PokelockeBossPlayerData {
  session.bossPlayer ??= { doneJobs: [], offered: {}, gymPicks: {}, championPicks: [], seen: [] };
  return session.bossPlayer;
}

// #region What is due

function getLastBattleOf(session: PokelockeSessionData, node: PokelockeNodePlan): PokelockeBattlePlan {
  return getPokelockeBattleSequence(session.generatedPlan).findLast(battle => battle.node.id === node.id)!;
}

function getNextGym({ generatedPlan }: PokelockeSessionData, from: PokelockeNodePlan): PokelockeNodePlan | undefined {
  const { nodes } = generatedPlan;
  return nodes.slice(nodes.findIndex(({ id }) => id === from.id)).find(({ kind }) => kind === PokelockeNodeKind.GYM);
}

/** The catch that is going on, or that has just ended. */
function getCatch(session: PokelockeSessionData): PokelockeBattlePlan | null {
  const last = peekPreviousPokelockeBattle(session);
  return last?.node.kind === PokelockeNodeKind.ROUTE && isWildStep(last) ? last : null;
}

/** What the friend could be doing, the most urgent first. */
function getDueJobs(session: PokelockeSessionData): DueJob[] {
  const jobs: DueJob[] = [];
  const next = peekNextPokelockeBattle(session);
  const { nodes } = session.generatedPlan;

  const spot = getCatch(session);
  const gym = spot && getNextGym(session, spot.node);
  if (spot && gym) {
    const battle = getLastBattleOf(session, gym);
    if ((getBossPlayerData(session).gymPicks[gym.id] ?? 0) < battle.step.opponent!.team.length) {
      jobs.push({ id: `${gym.id}-draft-${spot.node.id}`, kind: "gymDraft", battle });
    }
  }

  // The next battle counts as next as soon as the last one has begun.
  const isBetweenBattles = session.progress.settledBattleIndex === session.progress.nextBattleIndex;
  if (next && isBetweenBattles && isTownDue(session)) {
    const previous = nodes[nodes.findIndex(({ id }) => id === next.node.id) - 1];
    const champion = nodes.find(({ kind }) => kind === PokelockeNodeKind.CHAMPION);
    if (previous?.kind === PokelockeNodeKind.GYM && champion) {
      const battle = getLastBattleOf(session, champion);
      jobs.push({ id: `champion-draft-${previous.badgeNumber}`, kind: "championDraft", battle });
    }
    if (next.node.kind === PokelockeNodeKind.GYM) {
      jobs.push({ id: `${next.node.id}-prep`, kind: "gymPrep", battle: getLastBattleOf(session, next.node) });
    }
    if (next.node.kind === PokelockeNodeKind.ELITE_FOUR && champion) {
      jobs.push({ id: "champion-prep", kind: "championPrep", battle: getLastBattleOf(session, champion) });
    }
  }
  const { doneJobs } = getBossPlayerData(session);
  return jobs.filter(({ id }) => !doneJobs.includes(id));
}

/** Whether the main player is still busy, so that there is no hurry. */
export function isMainPlayerBusy(session: PokelockeSessionData, { due }: OpenJob): boolean {
  return due.kind === "gymDraft"
    ? session.progress.settledBattleIndex < session.progress.nextBattleIndex && !!getCatch(session)
    : isTownDue(session);
}

export function getSeconds({ due }: OpenJob): number {
  return due.kind === "gymPrep" ? SECONDS.gymPrep : due.kind === "championPrep" ? SECONDS.championPrep : SECONDS.draft;
}

/** Why the friend has to hurry. */
export function getReason(session: PokelockeSessionData, { due }: OpenJob): string {
  if (due.kind !== "gymDraft") {
    return "Your friend is leaving town!";
  }
  return didCatch(session) ? "They caught something!" : "It got away from them!";
}

/** Whether something was caught on the last route. What it was is a secret. */
export function didCatch(session: PokelockeSessionData): boolean {
  const nodeId = getCatch(session)?.node.id;
  return session.routeCatchLedger.some(entry => entry.routeNodeId === nodeId && entry.caught);
}

// #endregion
// #region Beginning

/** Begin whatever is due, if anything is. The same job always has the same options. */
export function openDueJob(session: PokelockeSessionData): OpenJob | null {
  const [due] = getDueJobs(session);
  if (!due) {
    return null;
  }
  const picker = new SeededPicker(`${session.runSeed}-${due.id}`);
  switch (due.kind) {
    case "gymDraft":
      return openGymDraft(session, due, picker);
    case "championDraft":
      return openChampionDraft(session, due, picker);
    case "gymPrep":
      return openGymPrep(due);
    case "championPrep":
      return openChampionPrep(session, due);
  }
}

function openDraft(
  due: DueJob,
  members: PreparedMember[],
  rest: Omit<BossJob & { kind: "draft" }, "kind" | "id" | "options">,
) {
  const job: BossJob = { kind: "draft", id: due.id, options: members.map(({ view }) => view), ...rest };
  return { due, job, members, work: { kind: "draft", index: 0 } as BossWork };
}

/** The place on the team that is up next: the aces first, and then whoever comes out right before them. */
function getGymSlot(size: number, picks: number): number {
  return size - 1 - picks;
}

function openGymDraft(session: PokelockeSessionData, due: DueJob, picker: SeededPicker): OpenJob {
  const { node, step } = due.battle;
  const data = getBossPlayerData(session);
  const { team } = step.opponent!;
  const picks = data.gymPicks[node.id] ?? 0;
  const slot = getGymSlot(team.length, picks);
  const planned = team[slot];
  const drafted = team.slice(slot + 1);
  const offered = data.offered[node.id] ?? [];
  const unavailable = new Set([...offered, ...team.map(({ speciesId }) => speciesId)]);
  const badges = node.badgeNumber! - 1;
  const species = pickDraftSpecies(
    picker,
    getGymPool(node.type!, badges).filter(id => !unavailable.has(id)),
    drafted.map(({ speciesId }) => speciesId),
    node.type,
    planned.speciesId,
  );
  const members = species.map(speciesId => {
    const isPlanned = speciesId === planned.speciesId;
    const heldItemId =
      planned.heldItemId && !isPlanned ? pickDraftItem(picker, speciesId, badges, drafted) : planned.heldItemId;
    return prepareMember(due.battle, slot, { ...planned, speciesId, ...(heldItemId ? { heldItemId } : {}) });
  });
  const routes = countRoutesTo(session, node);
  return openDraft(due, members, {
    team: "gym",
    title: `${node.label}: ${getTypeName(node.type!)} team, pick ${picks + 1} of ${Math.max(picks + 1, Math.min(routes, team.length))}`,
    type: node.type!,
    picked: drafted.map((member, index) => prepareMember(due.battle, slot + 1 + index, member).view),
    size: team.length,
  });
}

/** How many routes there are on the way to a gym, each with a draft. */
function countRoutesTo({ generatedPlan }: PokelockeSessionData, gym: PokelockeNodePlan): number {
  return generatedPlan.nodes.filter(
    ({ kind, badges }) => kind === PokelockeNodeKind.ROUTE && badges === gym.badgeNumber! - 1,
  ).length;
}

function openChampionDraft(session: PokelockeSessionData, due: DueJob, picker: SeededPicker): OpenJob {
  const { championPicks, offered } = getBossPlayerData(session);
  const { team } = due.battle.step.opponent!;
  const picked = championPicks.map(({ speciesId }) => speciesId);
  const pool = getChampionPool().filter(id => !(offered.champion ?? []).includes(id));
  // Built for the place that they are most likely to have in the end
  const slot = Math.max(0, team.length - 1 - picked.length);
  const members = pickDraftSpecies(picker, pool, picked).map(speciesId =>
    prepareMember(due.battle, slot, {
      speciesId,
      level: team[slot].level,
      heldItemId: pickDraftItem(picker, speciesId, GYMS, championPicks),
    }),
  );
  return openDraft(due, members, {
    team: "champion",
    title: `Your Champion team: pick ${championPicks.length + 1} of ${countChampionPicks(session)}`,
    type: null,
    picked: championPicks.map(
      (member, index) => prepareMember(due.battle, Math.max(0, team.length - 1 - index), member).view,
    ),
    size: countChampionPicks(session),
  });
}

/** How many Pokemon the friend will have picked for the Champion in the end, if they stay. */
function countChampionPicks(session: PokelockeSessionData): number {
  const isDue = getDueJobs(session).some(({ kind }) => kind === "championDraft");
  return getBossPlayerData(session).championPicks.length + (isDue ? 1 : 0) + GYMS - session.badges;
}

function openGymPrep(due: DueJob): OpenJob {
  const { node, step } = due.battle;
  const { team, isPair } = step.opponent!;
  const members = team.map((member, index) => prepareMember(due.battle, index, member));
  return openPrep(due, members, {
    team: "gym",
    title: `${node.label}: ${getTypeName(node.type!)} team`,
    type: node.type!,
    size: members.length,
    leads: isPair ? 2 : 1,
    maxEdits: GYM_EDITS,
  });
}

function openChampionPrep(session: PokelockeSessionData, due: DueJob): OpenJob {
  const { championPicks } = getBossPlayerData(session);
  const { team } = due.battle.step.opponent!;
  // Whoever is missing is somebody that the Champion would have had anyway.
  const isFree = ({ speciesId }: PokelockeTeamMember) => championPicks.every(pick => pick.speciesId !== speciesId);
  const others = team.toReversed().filter(isFree);
  const members = [...championPicks, ...others.slice(0, Math.max(0, CHAMPION_TEAM_SIZE - championPicks.length))].map(
    (member, index) => prepareMember(due.battle, Math.max(0, team.length - 1 - index), member),
  );
  return openPrep(due, members, {
    team: "champion",
    title: "Your Champion team",
    type: null,
    size: CHAMPION_TEAM_SIZE,
    leads: 1,
    maxEdits: CHAMPION_EDITS,
  });
}

function openPrep(
  due: DueJob,
  members: PreparedMember[],
  rest: Omit<BossJob & { kind: "prep" }, "kind" | "id" | "members">,
): OpenJob {
  const job: BossJob = { kind: "prep", id: due.id, members: members.map(({ view }) => view), ...rest };
  const order = members.slice(0, rest.size).map((_, index) => index);
  if (rest.team === "champion") {
    // The ace was picked first, and should not have to come out first.
    order.push(order.shift()!);
  }
  return { due, job, members, work: { kind: "prep", order, edits: [] } };
}

// #endregion
// #region Finishing

export function isLegalWork(job: BossJob, work: BossWork): boolean {
  if (job.kind === "draft" || work.kind === "draft") {
    return job.kind === work.kind && work.kind === "draft" && job.kind === "draft" && work.index in job.options;
  }
  const { order, edits } = work;
  return (
    order.length === Math.min(job.size, job.members.length)
    && new Set(order).size === order.length
    && order.every(index => index in job.members)
    && edits.length <= job.maxEdits
    && new Set(edits.map(({ member, slot }) => `${member}-${slot}`)).size === edits.length
    && edits.every(({ member, slot, moveId }) => job.members[member]?.swaps[slot]?.includes(moveId))
    && job.members.every((view, index) => {
      const moves = getEditedMoves(view, index, edits);
      return new Set(moves).size === moves.length;
    })
  );
}

export function getEditedMoves(
  view: MemberView,
  index: number,
  edits: readonly (BossWork & { kind: "prep" })["edits"][number][],
) {
  return view.moves.map(
    (moveId, slot) => edits.find(edit => edit.member === index && edit.slot === slot)?.moveId ?? moveId,
  );
}

/** Put the friend's work into the plan of the run. */
export function finishJob(session: PokelockeSessionData, { due, job, members, work }: OpenJob): void {
  const data = getBossPlayerData(session);
  const { node, step } = getLastBattleOf(session, due.battle.node);
  const opponent = step.opponent!;
  data.doneJobs.push(due.id);

  if (work.kind === "draft") {
    const { member } = members[work.index];
    const key = job.team === "gym" ? node.id : "champion";
    data.offered[key] = [...(data.offered[key] ?? []), ...members.map(option => option.member.speciesId)];
    if (job.team === "gym") {
      const picks = data.gymPicks[node.id] ?? 0;
      opponent.team[getGymSlot(opponent.team.length, picks)] = member;
      data.gymPicks[node.id] = picks + 1;
    } else {
      data.championPicks.push(member);
    }
    return;
  }

  const { order, edits } = work;
  const team = order.map(index => {
    const { member, view } = members[index];
    return { ...member, set: { ...member.set!, moves: getEditedMoves(view, index, edits) } };
  });
  if (job.team === "champion") {
    // Whoever was picked first is the ace, even if somebody else has to do without the best level for it.
    const { level, teraType: _, ...ace } = team[order.indexOf(Math.min(...order))];
    const levels = opponent.team.map(member => member.level).sort((a, b) => a - b);
    opponent.team = team.map(member => {
      const { teraType: _unused, ...rest } = member;
      const isAce = member.speciesId === ace.speciesId;
      return {
        ...rest,
        level: isAce ? levels.at(-1)! : Math.min(member.level, levels.at(-2) ?? level),
        ...(isAce ? { teraType: getPokemonSpecies(ace.set.speciesId).type1 } : {}),
      };
    });
    return;
  }
  opponent.team = team;
}

// #endregion
// #region What the friend knows

/** Write down what a battle has shown of the main player's Pokemon. */
export function noteSeenPokemon(session: PokelockeSessionData, place: string): void {
  const { seen } = getBossPlayerData(session);
  for (const pokemon of globalScene.getPlayerField()) {
    // Somebody in disguise would be written down as somebody else.
    if (!pokemon.isOnField() || pokemon.summonData.illusion || pokemon.summonData.speciesForm) {
      continue;
    }
    const index = seen.findIndex(({ pokemonId }) => pokemonId === pokemon.id);
    const old: SeenPokemon | undefined = seen[index];
    const { movesShown, abilityRevealed } = pokemon.waveData;
    const note: SeenPokemon = {
      pokemonId: pokemon.id,
      name: pokemon.getNameToRender(),
      speciesId: pokemon.species.speciesId,
      formIndex: pokemon.formIndex,
      gender: pokemon.gender,
      shiny: pokemon.shiny,
      variant: pokemon.variant,
      level: pokemon.level,
      types: pokemon.getTypes(false, false, true),
      moves: [...new Set([...(old?.moves ?? []), ...movesShown])],
      ability: abilityRevealed ? pokemon.getAbility().id : (old?.ability ?? null),
      place,
    };
    if (index === -1) {
      seen.push(note);
    } else {
      seen[index] = note;
    }
  }
}

function describeTeam(
  title: string,
  team: readonly PokelockeTeamMember[],
  size: number,
  type: TeamView["type"] = null,
): TeamView {
  const members = team.flatMap(({ set }) => {
    if (!set) {
      return [];
    }
    const { speciesId, formIndex, gender } = set;
    return { speciesId, formIndex, gender, name: getPokemonSpecies(speciesId).getName(formIndex) };
  });
  return { title, type, members, size };
}

export function createRunView(session: PokelockeSessionData): RunView {
  const { championPicks, seen, doneJobs } = getBossPlayerData(session);
  const battle = peekNextPokelockeBattle(session) ?? peekPreviousPokelockeBattle(session);
  const gym = battle && getNextGym(session, battle.node);
  const gymTeam = gym && getLastBattleOf(session, gym).step.opponent!.team;
  const champion = session.generatedPlan.nodes.find(({ kind }) => kind === PokelockeNodeKind.CHAMPION);
  const championTeam =
    champion && doneJobs.includes("champion-prep")
      ? getLastBattleOf(session, champion).step.opponent!.team
      : championPicks;
  const gone = new Set(session.deathBox.map(({ pokemon }) => pokemon.id));
  const notes = seen.map(
    ({ pokemonId, ...note }): NoteView => ({
      ...note,
      isGone: gone.has(pokemonId) || globalScene.getPlayerParty().some(({ id, hp }) => id === pokemonId && hp <= 0),
    }),
  );
  return {
    badges: session.badges,
    fallen: session.deathBox.length,
    gym: gym && gymTeam ? describeTeam(gym.label, gymTeam, gymTeam.length, gym.type) : null,
    champion: describeTeam(
      "Champion",
      championTeam,
      championTeam === championPicks ? countChampionPicks(session) : CHAMPION_TEAM_SIZE,
    ),
    notes: notes.reverse(),
  };
}

// #endregion
