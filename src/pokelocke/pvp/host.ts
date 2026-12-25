/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { type BattleAnim, CommonBattleAnim, MoveAnim, MoveChargeAnim } from "#data/battle-anims";
import { BattleType } from "#enums/battle-type";
import { UiMode } from "#enums/ui-mode";
import { createBattleView } from "#pokelocke/pvp/battle-view";
import { didCatch, noteSeenPokemon } from "#pokelocke/pvp/boss-jobs";
import { commandTurn, createSwitchAsk, createTurnAsk, isLegalChoice } from "#pokelocke/pvp/boss-options";
import { copyInviteLink } from "#pokelocke/pvp/invite";
import { JobDesk } from "#pokelocke/pvp/job-desk";
import { type Connection, getConnection, type OpenLink, openRelayLink, type PvpLink } from "#pokelocke/pvp/link";
import {
  type BattleView,
  type BossAsk,
  type BossChoice,
  type Cue,
  type HostMessage,
  PVP_VERSION,
  type PvpMessage,
  type RoomKind,
} from "#pokelocke/pvp/protocol";
import { getCurrentPokelockeBattle } from "#pokelocke/run/battle-setup";
import { isWildStep, peekPreviousPokelockeBattle } from "#pokelocke/run/run-progress";
import { saveAndQuit } from "#pokelocke/run/save-and-quit";
import { choose, confirmChoice } from "#pokelocke/ui/menu";
import i18next from "i18next";

const TICK_MS = 300;
const PING_MS = 5000;
/** A friend who has been quiet for this long has lost the connection. */
export const AWAY_MS = 13_000;

/** Phases whose messages only concern the main player, or give something away. */
const PRIVATE_PHASES =
  /^(Command|SelectTarget|EnemyCommand|Switch|CheckSwitch|Exp|ShowPartyExpBar|HidePartyExpBar|LevelUp|LearnMove|Evolution|FormChange|Title|SelectModifier|Pokelocke\w*)Phase$/;

export interface OpenAsk {
  ask: BossAsk;
  resolve: (choice: BossChoice | null) => void;
  choice: Promise<BossChoice | null>;
}

/** The browser of the main player: it runs the battles, and asks a friend what the opponents do. */
export class PvpHost {
  public readonly mode: RoomKind = "boss";
  protected readonly link: PvpLink;
  private readonly timer: number;
  private guest: string | null = null;
  private lastHeard = 0;
  private lastPing = 0;
  private lastStatus = "";
  /** What the friend has not decided yet. */
  private asks: OpenAsk[] = [];
  /** The decisions of this turn by position, made or not. */
  private readonly turn = new Map<number, OpenAsk>();
  private askCount = 0;
  private readonly desk = new JobDesk(
    message => this.send(message),
    (isDone, describe) => this.waitUntil(isDone, describe),
  );
  /** Whether the main player is reading that they have to wait. */
  public isWaiting = false;
  private isClosed = false;
  /** Set once there is nothing to come back to. */
  public isRunOver = false;
  protected readonly session = `${Date.now()}-${Math.random()}`;
  /** Friends who have left on purpose. What they sent before that can still arrive. */
  protected readonly gone = new Set<string>();

  constructor(
    public readonly code: string,
    openLink: OpenLink = openRelayLink,
  ) {
    this.link = openLink(code, "host", {
      onMessage: (message, from) => this.receive(message, from),
      onOpen: () => this.resend(),
    });
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  public get connection(): Connection {
    return getConnection(this.link, this.isGuestHere);
  }

  public get isGuestHere(): boolean {
    return this.guest !== null && Date.now() - this.lastHeard < AWAY_MS;
  }

  /** Whether anybody has been here who should know when the room closes. */
  protected get hasGuest(): boolean {
    return this.guest !== null;
  }

  /** Whether a person decides for the opponents of this battle. */
  public get isPlaying(): boolean {
    return isTrainerBattle();
  }

  /** Nothing that still waits for the friend goes on after this. */
  public close(): void {
    this.isClosed = true;
    window.clearInterval(this.timer);
    this.link.close(this.hasGuest ? { t: "closed", isOver: this.isRunOver } : undefined);
    this.asks = [];
  }

  // #region Messages

  protected send(message: HostMessage): void {
    if (this.guest) {
      this.link.send(message, this.guest);
    }
  }

  protected receive(message: PvpMessage, from: string): void {
    if (message.t === "bye") {
      this.guest = from === this.guest ? null : this.guest;
      this.gone.add(from);
      return;
    }
    if (message.t === "hello") {
      this.gone.delete(from);
    } else if (this.gone.has(from)) {
      return;
    }
    const wasHere = this.isGuestHere;
    const isNew = from !== this.guest;
    if (isNew) {
      if (this.isGuestHere) {
        this.link.send({ t: "full" }, from);
        return;
      }
      this.guest = from;
    }
    this.lastHeard = Date.now();
    if (isNew || message.t === "hello") {
      this.send({ t: "welcome", version: PVP_VERSION, mode: this.mode, session: this.session });
      this.resend();
    }
    if (!wasHere) {
      this.desk.restartClock();
    }
    if (message.t === "work") {
      this.desk.receive(message.id, message.work, message.isDone);
    }
    if (message.t === "moves") {
      this.desk.changeMoves(message);
    }
    if (message.t === "choice") {
      const entry = this.asks.find(({ ask }) => ask.id === message.id);
      if (!entry) {
        this.send({ t: "taken", id: message.id });
      } else if (isLegalChoice(entry.ask, message.choice)) {
        this.settle(entry, message.choice);
      } else {
        // Forget that answer, and ask again.
        this.send({ t: "taken", id: message.id });
        this.send({ t: "ask", ask: entry.ask });
      }
    }
  }

  /** Tell the friend everything again, in case something got lost. */
  protected resend(): void {
    this.lastStatus = "";
    this.desk.resend();
    this.tick();
    this.repeatAsks();
  }

  private repeatAsks(): void {
    for (const { ask } of this.asks) {
      this.send({ t: "ask", ask });
    }
  }

  /** Let the friend see what changed since the last time. */
  public tick(): void {
    if (!this.isGuestHere) {
      return;
    }
    let status: HostMessage;
    try {
      status = this.isBattleShown()
        ? { t: "battle", view: this.createView() }
        : { t: "scene", text: this.describeScene() };
    } catch (error) {
      // The scene can be between two states. The next tick is soon enough.
      console.warn("No view for the boss player:", error);
      return;
    }
    const json = JSON.stringify(status);
    if (json !== this.lastStatus) {
      this.lastStatus = json;
      this.send(status);
    }
    this.tickJobs();
    if (Date.now() - this.lastPing > PING_MS) {
      this.lastPing = Date.now();
      this.send({ t: "ping" });
      // If a question got lost, both would wait for each other forever. The friend ignores what they already have.
      this.repeatAsks();
    }
  }

  /** Whether the friend has anything to do with what is going on in battle. */
  protected isBattleShown(): boolean {
    return isTrainerBattle();
  }

  protected createView(): BattleView {
    noteSeenPokemon(globalScene.pokelocke!, getCurrentPokelockeBattle()?.node.label ?? "");
    return createBattleView();
  }

  protected describeScene(): string {
    return describeScene();
  }

  protected translate(text: string): string {
    return turnAround(text);
  }

  protected tickJobs(): void {
    this.desk.tick();
  }

  public showText(text: string): void {
    const phase = globalScene.phaseManager.getCurrentPhase()?.phaseName ?? "";
    const line = text.replace(/@[a-z]\{.*?\}/g, "").trim();
    if (line && !this.isWaiting && this.isGuestHere && this.isBattleShown() && !PRIVATE_PHASES.test(phase)) {
      this.tick();
      this.send({ t: "text", text: this.translate(line) });
    }
  }

  /** Let the friend see and hear something too. */
  public showCue(cue: Cue): void {
    if (!this.isGuestHere || !this.isBattleShown()) {
      return;
    }
    // Damage has already been done by now, but the bar only goes down after the hit.
    if (cue.kind !== "hit") {
      this.tick();
    }
    this.send({ t: "cue", cue });
  }

  public showAnim(anim: BattleAnim, onSubstitute: boolean): void {
    const user = anim.user?.getBattlerIndex();
    if (user === undefined) {
      return;
    }
    const target = anim.target?.getBattlerIndex() ?? user;
    if (anim instanceof MoveChargeAnim) {
      this.showCue({ kind: "charge", charge: anim.chargeAnim, move: anim.move, user });
    } else if (anim instanceof MoveAnim) {
      this.showCue({ kind: "move", move: anim.move, user, target, onSubstitute });
    } else if (anim instanceof CommonBattleAnim && anim.commonAnim) {
      this.showCue({ kind: "common", anim: anim.commonAnim, user, target });
    }
  }

  /** Before a battle begins, the friend has to be there, and done with whatever they are doing. */
  public async finishWork(): Promise<void> {
    await this.waitForGuest();
    this.tick();
    await this.desk.waitUntilDone();
  }

  protected async waitForGuest(): Promise<void> {
    if (!this.isGuestHere) {
      await this.waitUntil(
        () => this.isGuestHere,
        () => "",
      );
    }
  }

  // #endregion
  // #region Decisions

  protected open(create: (id: string) => BossAsk | null): OpenAsk | null {
    const ask = create(`${Date.now()}-${this.askCount++}`);
    if (!ask) {
      return null;
    }
    let resolve!: OpenAsk["resolve"];
    const choice = new Promise<BossChoice | null>(done => (resolve = done));
    const entry = { ask, resolve, choice };
    this.asks.push(entry);
    this.tick();
    this.send({ t: "ask", ask });
    return entry;
  }

  protected settle(entry: OpenAsk, choice: BossChoice | null): void {
    this.asks = this.asks.filter(other => other !== entry);
    this.send({ t: "taken", id: entry.ask.id });
    entry.resolve(choice);
  }

  /** Ask for the coming turn as soon as it begins, so that both players can think at the same time. */
  public beginTurn(): void {
    for (const entry of this.asks) {
      this.settle(entry, null);
    }
    this.turn.clear();
    this.openTurnAsks();
  }

  protected openTurnAsks(): void {
    if (this.isPlaying) {
      globalScene.getEnemyField().forEach((pokemon, slot) => {
        if (pokemon.isActive(true)) {
          this.askForTurn(slot, id => createTurnAsk(id, slot));
        }
      });
    }
  }

  protected askForTurn(slot: number, create: (id: string) => BossAsk | null): void {
    const entry = this.open(create);
    if (entry) {
      this.turn.set(slot, entry);
    }
  }

  protected async getTurnChoice(slot: number): Promise<BossChoice | null> {
    const entry = this.turn.get(slot);
    return entry ? this.waitFor(entry) : null;
  }

  protected async askNow(create: (id: string) => BossAsk | null): Promise<BossChoice | null> {
    const entry = this.open(create);
    return entry ? this.waitFor(entry) : null;
  }

  /** @returns Whether the boss player has given this Pokemon something to do */
  public async commandTurn(slot: number): Promise<boolean> {
    const choice = await this.getTurnChoice(slot);
    return choice !== null && commandTurn(slot, choice);
  }

  /** @returns The team position of whoever the boss player sends out, or -1 if the computer should pick */
  public async pickSwitch(slot: number): Promise<number> {
    const choice = this.isPlaying ? await this.askNow(id => createSwitchAsk(id, slot)) : null;
    return choice?.kind === "switch" ? globalScene.getEnemyParty().findIndex(({ id }) => id === choice.pokemonId) : -1;
  }

  protected async waitFor(entry: OpenAsk): Promise<BossChoice | null> {
    let isDone = false;
    void entry.choice.then(() => (isDone = true));
    // Most of the time they have already picked.
    await new Promise(resolve => window.setTimeout(resolve, 50));
    if (isDone) {
      return entry.choice;
    }

    await this.waitUntil(
      () => isDone,
      () => "Your friend is thinking...",
    );
    return entry.choice;
  }

  /**
   * Hold the game until something has happened on the other side.
   * Nobody ever plays for a friend who is gone: the run waits for them, or for whoever joins instead.
   * @param describe - What the main player reads while the friend is there
   */
  public async waitUntil(isDone: () => boolean, describe: () => string): Promise<void> {
    const { ui } = globalScene;
    this.isWaiting = true;
    await ui.setMode(UiMode.MESSAGE);
    let isAsking = false;
    let asked: Connection = "away";
    let shown = "";
    await new Promise<void>(resolve => {
      const watch = window.setInterval(() => {
        if (this.isClosed) {
          // The run was left. Going on would only disturb whatever comes next.
          window.clearInterval(watch);
          return;
        }
        if (isDone()) {
          window.clearInterval(watch);
          resolve();
          return;
        }
        if (isAsking) {
          if (this.connection !== asked && ui.getMode() === UiMode.OPTION_SELECT && !ui.isTransitioning()) {
            isAsking = false;
            shown = "";
            void ui.setMode(UiMode.MESSAGE);
          }
          return;
        }
        if (ui.getMode() !== UiMode.MESSAGE || ui.isTransitioning()) {
          // The main player has opened the menu.
          shown = "";
          return;
        }
        if (!this.isGuestHere) {
          isAsking = true;
          asked = this.connection;
          void this.offerBreak().then(() => (isAsking = false));
          return;
        }
        const text = describe();
        if (text !== shown) {
          shown = text;
          ui.showText(text, 0);
        }
      }, 100);
    });
    await ui.setMode(UiMode.MESSAGE);
    ui.clearText();
    this.isWaiting = false;
  }

  /** The friend is gone. The main player can wait for them, or take a break as well. */
  private async offerBreak(): Promise<void> {
    const isSaved = !!globalScene.pokelocke;
    const reason =
      this.connection === "offline"
        ? "No connection. Trying again... The run waits."
        : "Your friend isn't here. The run waits for them.";
    const isLeaving = await choose(`${reason} Room code: ${this.code}`, [
      { label: "Copy link", value: false },
      { label: isSaved ? "Save and quit" : "Back to the title", value: true },
    ]);
    if (this.isClosed) {
      return;
    }
    if (!isLeaving) {
      await copyInviteLink(this.code);
    } else if (
      globalScene.currentBattle?.turn <= 1
      || !isInPokelockeBattle()
      || (await confirmChoice("This battle will start over when you come back. Quit?", "Quit", "Stay"))
    ) {
      saveAndQuit();
    }
  }

  // #endregion
}

/** Messages call the opponents of the main player foes. For the boss player it is the other way round. */
export function turnAround(text: string): string {
  const foe = (name: string) => i18next.t("battle:foePokemonWithAffix", { pokemonName: name });
  const mark = "\u0000";
  let line = text;
  const own = globalScene.getEnemyField().map(pokemon => pokemon.getNameToRender());
  own.forEach((name, index) => (line = line.replaceAll(foe(name), `${mark}${index}${mark}`)));
  const others = new Set(globalScene.getPlayerField().map(pokemon => pokemon.getNameToRender()));
  for (const name of others) {
    // Said by the main player to their own Pokemon
    if (line === i18next.t("battle:playerGo", { pokemonName: name })) {
      return `Your friend sent out ${name}!`;
    }
    if (line === i18next.t("battle:playerComeBack", { pokemonName: name })) {
      return `Your friend withdrew ${name}!`;
    }
    line = line.replaceAll(name, foe(name));
  }
  own.forEach((name, index) => (line = line.replaceAll(`${mark}${index}${mark}`, name)));
  return line;
}

export function isInPokelockeBattle(): boolean {
  const { currentBattle, pokelocke, gameMode } = globalScene;
  return (
    !!gameMode?.isNuzlockeRoguelite
    && !!pokelocke
    && !!currentBattle
    && pokelocke.progress.settledBattleIndex !== pokelocke.progress.nextBattleIndex
    && globalScene.getEnemyParty().length > 0
  );
}

/** Wild Pokemon are nobody's. */
function isTrainerBattle(): boolean {
  return isInPokelockeBattle() && globalScene.currentBattle.battleType === BattleType.TRAINER;
}

/** What the friend reads until the run is on its way, or `null` from then on. */
export function describeStart(): string | null {
  const phase = globalScene.phaseManager.getCurrentPhase()?.phaseName;
  if (phase === "PokelockeStarterPhase") {
    return "Your friend is getting the run ready.";
  }
  return !globalScene.pokelocke || phase === "TitlePhase" ? "You're in! Waiting for your friend to start." : null;
}

function describeScene(): string {
  const start = describeStart();
  if (start) {
    return start;
  }
  const session = globalScene.pokelocke!;
  const phase = globalScene.phaseManager.getCurrentPhase()?.phaseName;
  if (phase === "PokelockeTownPhase") {
    return "Your friend is in town.";
  }
  const { nextBattleIndex, settledBattleIndex } = session.progress;
  const last = peekPreviousPokelockeBattle(session);
  if (nextBattleIndex === settledBattleIndex && last && isWildStep(last)) {
    return `Your friend ${didCatch(session) ? "caught something" : "caught nothing"} on ${last.node.label}.`;
  }
  return globalScene.currentBattle?.battleType === BattleType.WILD
    && session.progress.settledBattleIndex !== session.progress.nextBattleIndex
    ? "Your friend is looking for Pokemon."
    : "Your friend is on the way to the next battle.";
}
