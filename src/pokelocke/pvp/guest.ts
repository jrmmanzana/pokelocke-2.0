/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import { keepSpoils } from "#pokelocke/coop/spoils";
import { AWAY_MS } from "#pokelocke/pvp/host";
import { forgetFriend, rememberFriend } from "#pokelocke/pvp/last-room";
import { type Connection, getConnection, type OpenLink, openRelayLink, type PvpLink } from "#pokelocke/pvp/link";
import {
  type BattleView,
  type BossAsk,
  type BossChoice,
  type BossJob,
  type BossTeam,
  type BossWork,
  type Cue,
  type GuestMessage,
  type HostMessage,
  type PictureView,
  PVP_VERSION,
  type PvpMessage,
  type RoomKind,
  type RosterView,
  type RunView,
} from "#pokelocke/pvp/protocol";
import type { PokelockeUnlockEvent } from "#pokelocke/rules/unlocks";

const TICK_MS = 1000;
/** A choice is sent again until the other side has it. */
const REPEAT_MS = 2500;
const PING_MS = 4000;
/** Whoever is this far behind skips ahead, for example after looking at another tab. */
const LATE_MS = 6000;
/** Nothing takes longer than this. If it does, something went wrong, and the battle should go on. */
const STUCK_MS = 12_000;

const AWAY_NOTICE = "Your friend isn't in the room right now. The run waits for you both.";
const NOT_SHARED_NOTICE = "Your friend isn't sharing their game right now. It shows up here when they do.";

/** Shows what happens. The next thing only happens once the promise resolves. */
export interface Performer {
  /** @param isLate - Whether to get it over with */
  battle(view: BattleView, isLate: boolean): Promise<void>;
  /** @param cues - What happens at the same time */
  cues(cues: Cue[]): Promise<void>;
  text(text: string): Promise<void>;
  clear(): void;
}

type MovesMessage = Extract<GuestMessage, { t: "moves" }>;
type StageMessage = Extract<
  HostMessage,
  { t: "battle" | "picture" | "cue" | "text" | "scene" | "ask" | "run" | "rosters" | "job" }
>;

/** The browser of the boss player: it shows what the main player's browser reports, and sends choices back. */
export class PvpGuest {
  private readonly link: PvpLink;
  private readonly timer: number;
  private lastHeard = 0;
  /** What has happened, but has not been shown yet. */
  private queue: { message: StageMessage; at: number }[] = [];
  private isPerforming = false;
  private lastSent = 0;
  /** Choices that the other side has not confirmed yet. */
  private readonly sent = new Map<string, { choice: BossChoice; at: number }>();

  /** The battle that is going on, if any. */
  public view: BattleView | null = null;
  /** What the screen of the player looks like outside of battle, for those who watch. */
  public picture: PictureView | null = null;
  /** What to read while nothing is going on. */
  public notice = "Looking for the room...";
  /** The last battle message. */
  public text = "";
  /** What the boss player still has to decide. */
  public asks: BossAsk[] = [];
  public mode: RoomKind = "boss";
  public run: RunView | null = null;
  /** What there is to do between battles, and how far it has got. */
  public job: BossJob | null = null;
  public work: BossWork | null = null;
  /** Finished work that the other side has not confirmed yet. */
  private readonly sentWork = new Map<string, { work: BossWork; at: number }>();
  private rosters: RosterView[] = [];
  /** Moves that the other side has not confirmed yet, by who they are for. */
  private readonly sentMoves = new Map<string, { message: MovesMessage; at: number }>();
  /** Time can start to run out for something that is not on screen yet. */
  private clock: { id: string; end: number; reason: string } | null = null;
  private isRoomFull = false;
  /** Which opening of the room this is about. */
  private session = "";
  /** Whether the room was closed on purpose. What was sent before that can still arrive. */
  private isRoomClosed = false;
  private awayNotice = "";
  /** Unlocks that the player has not read about yet. */
  public news: PokelockeUnlockEvent[] = [];
  /** Why it is over, if it is. */
  public problem = "";

  constructor(
    public readonly code: string,
    private readonly onChange: () => void,
    private readonly performer: Performer | null = null,
    openLink: OpenLink = openRelayLink,
  ) {
    this.link = openLink(code, "guest", { onMessage: message => this.receive(message), onOpen: () => this.greet() });
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  /** Whether this is a good moment to read about unlocks. */
  public get hasNews(): boolean {
    return this.news.length > 0 && !this.view && this.asks.length === 0;
  }

  public get connection(): Connection {
    return getConnection(this.link, this.isHostHere);
  }

  public get isHostHere(): boolean {
    return Date.now() - this.lastHeard < AWAY_MS;
  }

  public close(): void {
    window.clearInterval(this.timer);
    this.link.close({ t: "bye" });
  }

  /** Whether this Pokemon is already on its way in, for the other Pokemon on the field. */
  public isComingIn(pokemonId: number): boolean {
    return [...this.sent.values()].some(({ choice }) => choice.kind === "switch" && choice.pokemonId === pokemonId);
  }

  public choose(ask: BossAsk, choice: BossChoice): void {
    this.asks = this.asks.filter(({ id }) => id !== ask.id);
    this.sent.set(ask.id, { choice, at: Date.now() });
    this.link.send({ t: "choice", id: ask.id, choice });
    if (this.asks.length === 0) {
      this.text = "Waiting for your friend...";
    }
    this.onChange();
  }

  /** Seconds left for the job, and why there is a hurry. */
  public get countdown(): { seconds: number; reason: string } | null {
    const { clock, job } = this;
    return clock && job?.id === clock.id
      ? { seconds: Math.max(0, Math.ceil((clock.end - Date.now()) / 1000)), reason: clock.reason }
      : null;
  }

  /** Whoever is on a team so far, with the moves that they have been given. */
  public getRoster(team: BossTeam): RosterView | null {
    const roster = this.rosters.find(other => other.team === team);
    return roster
      ? {
          ...roster,
          members: roster.members.map(member => {
            const sent = this.sentMoves.get(`${team}-${member.speciesId}`);
            return sent ? { ...member, moves: sent.message.moves } : member;
          }),
        }
      : null;
  }

  public changeMoves(team: BossTeam, speciesId: SpeciesId, moves: MoveId[]): void {
    const message: MovesMessage = { t: "moves", team, speciesId, moves };
    this.sentMoves.set(`${team}-${speciesId}`, { message, at: Date.now() });
    this.link.send(message);
    this.onChange();
  }

  /** The other side has the moves, or has turned them down because it was too late. */
  private confirmMoves(): void {
    for (const [key, { message, at }] of this.sentMoves) {
      const member = this.rosters
        .find(({ team }) => team === message.team)
        ?.members.find(({ speciesId }) => speciesId === message.speciesId);
      if (!member || `${member.moves}` === `${message.moves}` || Date.now() - at > REPEAT_MS) {
        this.sentMoves.delete(key);
      }
    }
  }

  /** Let the other side know how far this is, so that it counts if time runs out. */
  public doWork(work: BossWork, isDone = false): void {
    const { job } = this;
    if (!job) {
      return;
    }
    this.work = work;
    this.link.send({ t: "work", id: job.id, work, isDone });
    if (isDone) {
      this.sentWork.set(job.id, { work, at: Date.now() });
      this.job = null;
      this.work = null;
    }
    this.onChange();
  }

  /** The same for something that is only highlighted, which nothing on screen depends on. */
  public point(work: BossWork): void {
    if (this.job) {
      this.work = work;
      this.link.send({ t: "work", id: this.job.id, work, isDone: false });
    }
  }

  private greet(): void {
    this.lastSent = Date.now();
    this.link.send({ t: "hello", version: PVP_VERSION });
  }

  private tick(): void {
    const now = Date.now();
    if (this.problem) {
      if (this.isRoomFull && now - this.lastSent > PING_MS) {
        this.greet();
      }
      return;
    }
    for (const [id, entry] of this.sent) {
      if (now - entry.at > REPEAT_MS) {
        entry.at = now;
        this.link.send({ t: "choice", id, choice: entry.choice });
      }
    }
    for (const [id, entry] of this.sentWork) {
      if (now - entry.at > REPEAT_MS) {
        entry.at = now;
        this.link.send({ t: "work", id, work: entry.work, isDone: true });
      }
    }
    for (const entry of this.sentMoves.values()) {
      if (now - entry.at > REPEAT_MS) {
        this.link.send(entry.message);
      }
    }
    const { countdown, work } = this;
    if (countdown?.seconds === 0 && work) {
      this.doWork(work, true);
    } else if (countdown) {
      this.onChange();
    }
    if (now - this.lastSent < PING_MS) {
      return;
    }
    if (this.isHostHere) {
      this.lastSent = now;
      this.link.send({ t: "ping" });
      return;
    }
    this.greet();
    const away = this.awayNotice || (this.lastHeard ? this.describeAbsence() : "Looking for the room...");
    this.showAway(this.connection === "offline" ? "No connection. Trying again..." : away);
  }

  private describeAbsence(): string {
    return this.mode === "watch" ? NOT_SHARED_NOTICE : AWAY_NOTICE;
  }

  /** Nothing can be done until the other side is back. */
  private showAway(notice: string): void {
    if (this.view || this.job || this.picture || notice !== this.notice) {
      this.view = null;
      this.picture = null;
      this.asks = [];
      this.job = null;
      this.queue = [];
      this.performer?.clear();
      this.notice = notice;
      this.onChange();
    }
  }

  private receive(message: PvpMessage): void {
    if (message.t === "closed") {
      this.isRoomClosed = true;
      this.lastHeard = 0;
      this.awayNotice = message.isOver
        ? "The run is over. You can leave, or wait for the next one."
        : this.describeAbsence();
      if (message.isOver) {
        forgetFriend(this.code);
      }
      this.showAway(this.awayNotice);
      return;
    }
    if (this.isRoomClosed && message.t !== "welcome") {
      return;
    }
    this.isRoomClosed = false;
    this.awayNotice = "";
    this.lastHeard = Date.now();
    switch (message.t) {
      case "welcome":
        this.mode = message.mode;
        if (message.mode !== "watch") {
          rememberFriend(this.code, message.mode);
        }
        if (message.session !== this.session) {
          // Whatever was asked before the room was opened again does not count any more.
          this.session = message.session;
          this.asks = [];
          this.sent.clear();
          this.queue = [];
          this.job = null;
        }
        this.problem = "";
        if (message.version !== PVP_VERSION) {
          this.problem = "One of you has an older version of the game. Reload the page on both sides.";
        }
        break;
      case "full":
        // It may have been this player in another tab, whose place is free after a moment.
        this.problem = "Somebody else is in this room. You're in as soon as they leave.";
        this.isRoomFull = true;
        break;
      case "taken":
        this.asks = this.asks.filter(({ id }) => id !== message.id);
        this.queue = this.queue.filter(
          ({ message: other }) =>
            (other.t !== "ask" || other.ask.id !== message.id) && (other.t !== "job" || other.job.id !== message.id),
        );
        this.sent.delete(message.id);
        this.sentWork.delete(message.id);
        if (this.job?.id === message.id) {
          this.job = null;
          this.work = null;
        }
        break;
      case "clock":
        this.clock = { id: message.id, end: this.lastHeard + message.seconds * 1000, reason: message.reason };
        break;
      case "spoils":
        this.news.push(...keepSpoils(message.spoils));
        break;
      case "scene":
      case "run":
      case "rosters":
      case "job":
      case "battle":
      case "picture":
      case "text":
      case "cue":
      case "ask":
        this.queue.push({ message, at: this.lastHeard });
        void this.perform();
        return;
      default:
        return;
    }
    this.onChange();
  }

  /** Show everything that is waiting, in order. */
  private async perform(): Promise<void> {
    if (this.isPerforming) {
      return;
    }
    this.isPerforming = true;
    while (this.queue.length > 0) {
      const { message, at } = this.queue.shift()!;
      const isLate = Date.now() - at > LATE_MS;
      const show = this.show(message, isLate);
      if (show) {
        const stuck = new Promise<void>(resolve => setTimeout(resolve, STUCK_MS));
        await Promise.race([show, stuck]).catch(error => console.error("Could not show", message, error));
      }
    }
    this.isPerforming = false;
  }

  private show(message: StageMessage, isLate: boolean): Promise<void> | undefined {
    const { performer } = this;
    switch (message.t) {
      case "scene":
        this.view = null;
        this.asks = [];
        this.sent.clear();
        this.text = "";
        this.notice = message.text;
        performer?.clear();
        this.onChange();
        return;
      case "run":
        this.run = message.run;
        this.onChange();
        return;
      case "rosters":
        this.rosters = message.rosters;
        this.confirmMoves();
        this.onChange();
        return;
      case "job":
        if (!this.sentWork.has(message.job.id)) {
          // Whoever was only gone for a moment goes on where they were.
          this.work = this.job?.id === message.job.id && this.work ? this.work : message.work;
          this.job = message.job;
        }
        this.onChange();
        return;
      case "battle":
        this.view = message.view;
        this.picture = null;
        this.onChange();
        return performer?.battle(message.view, isLate);
      case "picture":
        this.picture = message.picture;
        this.onChange();
        return;
      case "text":
        this.text = message.text;
        this.onChange();
        return isLate ? undefined : performer?.text(message.text);
      case "cue":
        return isLate && message.cue.kind !== "faint" ? undefined : performer?.cues(this.takeSpread(message.cue));
      case "ask":
        if (!this.sent.has(message.ask.id) && !this.asks.some(({ id }) => id === message.ask.id)) {
          this.asks = [...this.asks, message.ask];
        }
        this.onChange();
    }
  }

  /** A move that hits several Pokemon hits them all at once. */
  private takeSpread(first: Cue): Cue[] {
    const cues = [first];
    while (first.kind === "move") {
      const next = this.queue[0]?.message;
      if (
        next?.t !== "cue"
        || next.cue.kind !== "move"
        || next.cue.move !== first.move
        || next.cue.user !== first.user
      ) {
        break;
      }
      // Moves that hit the same Pokemon several times do so one after the other.
      const { target } = next.cue;
      if (cues.some(cue => cue.kind === "move" && cue.target === target)) {
        break;
      }
      cues.push(next.cue);
      this.queue.shift();
    }
    return cues;
  }
}
