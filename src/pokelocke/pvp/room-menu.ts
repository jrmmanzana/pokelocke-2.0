/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { isApp, isDev } from "#constants/app-constants";
import type { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { BattleStage } from "#pokelocke/pvp/battle-stage";
import { BossScreen, hasOwnScreen } from "#pokelocke/pvp/boss-screen";
import { PvpGuest } from "#pokelocke/pvp/guest";
import type { PvpHost } from "#pokelocke/pvp/host";
import { copyInviteLink, getInviteLink, ROOM_PARAMETER } from "#pokelocke/pvp/invite";
import { type Connection, cleanRoomCode } from "#pokelocke/pvp/link";
import { pickLoot } from "#pokelocke/pvp/loot-menu";
import type { BossAsk, Question, RoomMode } from "#pokelocke/pvp/protocol";
import { setCurrentGuest } from "#pokelocke/pvp/room-status";
import { closeRoom, leaveWithPage, resumeWatching, startHosting } from "#pokelocke/pvp/rooms";
import { getRunMode, RUN_MODE_LABELS } from "#pokelocke/run/run-mode";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { ListScreen } from "#pokelocke/ui/list-screen";
import { choose, confirmChoice, type MenuOption, say } from "#pokelocke/ui/menu";
import { StarterScreen } from "#pokelocke/ui/starter-screen";
import { announceUnlocks } from "#pokelocke/ui/unlocks";

/** Whether this build has a relay for rooms: development servers and the hosted version do. */
export const canPlayTogether = isDev || isApp;

/** The room that the page address leads to. The address stays as it is, so that a reload leads back there. */
export function getRoomRequest(): string | null {
  return canPlayTogether ? cleanRoomCode(new URL(window.location.href).searchParams.get(ROOM_PARAMETER)) : null;
}

/**
 * Everything that comes before a new run. With a friend, that includes waiting for them in a room.
 * @returns Whether to begin
 */
export async function prepareNewRun(): Promise<boolean> {
  while (canPlayTogether) {
    const kind = await choose<"solo" | "multiplayer" | null>("New game: on your own, or with a friend?", [
      { label: "Solo", value: "solo" },
      { label: "Multiplayer", value: "multiplayer" },
      { label: "Back", value: null },
    ]);
    if (kind === null) {
      return false;
    }
    if (kind === "solo") {
      resumeWatching();
      break;
    }
    const mode = await choose<RoomMode | "guest" | null>("What kind of game?", [
      { label: "Co-op: side by side", value: "coop" },
      { label: "PvP: friend plays the bosses", value: "boss" },
      { label: "Join with a code", value: "guest" },
      { label: "Back", value: null },
    ]);
    if (mode === "guest") {
      await enterCode();
    } else if (mode && (await waitInRoom(startHosting(undefined, undefined, mode), "Start new run"))) {
      return true;
    }
  }
  return true;
}

/** @returns Which kind of run to load, or `null` to go back */
export async function chooseRunsToLoad(): Promise<"solo" | "multiplayer" | null> {
  while (canPlayTogether) {
    const kind = await choose<"solo" | "multiplayer" | null>("Load game: which kind?", [
      { label: "Solo", value: "solo" },
      { label: "Multiplayer", value: "multiplayer" },
      { label: "Back", value: null },
    ]);
    if (kind !== "multiplayer") {
      return kind;
    }
    const role = await choose<"host" | "guest" | null>("Who has the saved run?", [
      { label: "I do", value: "host" },
      { label: "My friend: join with a code", value: "guest" },
      { label: "Back", value: null },
    ]);
    if (role === "host") {
      return kind;
    }
    if (role === "guest") {
      await enterCode();
    }
  }
  return "solo";
}

/**
 * Open the room of a saved run, and wait there until somebody joins.
 * @returns Whether to go on. A run for one player always does
 */
export async function prepareSavedRun(session: PokelockeSessionData | undefined): Promise<boolean> {
  const mode = getRunMode(session);
  if (mode === "solo" && canPlayTogether) {
    resumeWatching();
  }
  return (
    mode === "solo"
    || !canPlayTogether
    || waitInRoom(startHosting(session?.room?.code, undefined, mode), "Continue run")
  );
}

/** @returns Whether both are there and want to begin. If not, the room is closed */
export async function waitInRoom(host: PvpHost, startLabel: string): Promise<boolean> {
  const mode = host.mode === "watch" ? "" : RUN_MODE_LABELS[host.mode];
  let isLinkCopied = false;
  while (true) {
    const { connection } = host;
    const isGuestHere = connection === "here";
    const status = isGuestHere
      ? "Your friend is here!"
      : connection === "offline"
        ? "Connecting..."
        : isLinkCopied
          ? "Link copied! Waiting for your friend to open it."
          : "Give your friend this code or the link, and wait for them here.";
    const options: MenuOption<"start" | "copy" | "leave" | "refresh">[] = [
      { label: "Copy link", value: "copy" },
      { label: "Leave room", value: "leave" },
    ];
    if (isGuestHere) {
      options.unshift({ label: startLabel, value: "start" });
    }
    const change = watchForFriend(host, connection);
    const action = await Promise.race([choose(`${mode} room ${host.code}. ${status}`, options), change.promise]);
    change.stop();
    if (action === "copy") {
      isLinkCopied = await copyInviteLink(host.code);
    } else if (action === "start") {
      return true;
    } else if (action === "leave") {
      closeRoom();
      return false;
    }
  }
}

/** Notice when the friend comes or goes while the menu of the room is open. */
function watchForFriend(host: PvpHost, before: Connection): { promise: Promise<"refresh">; stop: () => void } {
  const { ui } = globalScene;
  let timer = 0;
  const promise = new Promise<"refresh">(resolve => {
    timer = window.setInterval(() => {
      // In any other mode, the player has just picked something, or the menu is not there yet.
      if (host.connection !== before && ui.getMode() === UiMode.OPTION_SELECT && !ui.isTransitioning()) {
        resolve("refresh");
      }
    }, 250);
  });
  return { promise, stop: () => window.clearInterval(timer) };
}

async function enterCode(): Promise<void> {
  const { ui } = globalScene;
  const input = await new Promise<string | null>(resolve => {
    void ui.setOverlayMode(
      UiMode.RENAME_POKEMON,
      { title: "Join a room", label: "Code", submitLabel: "Join", buttonActions: [resolve, () => resolve(null)] },
      "",
    );
  });
  await ui.revertMode();
  if (input === null) {
    return;
  }
  const code = cleanRoomCode(atob(input));
  if (code) {
    window.location.assign(getInviteLink(code));
  } else {
    await say("A room code has 6 letters and digits.");
  }
}

/** Play in somebody else's room. This page does nothing else until it is loaded again. */
export async function joinRoom(code: string): Promise<void> {
  let screen: BossScreen | null = null;
  const stage = new BattleStage();
  const guest = new PvpGuest(code, () => screen?.update(), {
    battle: (view, isLate) => stage.apply(view, isLate),
    cues: async cues => void (await Promise.all(cues.map(cue => stage.play(cue)))),
    text: async text => screen?.type(text),
    clear: () => stage.clear(),
  });
  screen = new BossScreen(guest);
  setCurrentGuest(guest);
  leaveWithPage(() => guest.close());
  // The browser would use this key to go to its own buttons.
  window.addEventListener("keydown", event => {
    if (event.key === "Tab") {
      event.preventDefault();
      if (!event.repeat && globalScene.ui.getMode() === UiMode.POKELOCKE_SCREEN) {
        screen?.toggleNotebook();
      }
    }
  });
  while (true) {
    const ask = guest.asks[0];
    if (ask?.starter) {
      await pickOwnStarter(guest, ask, ask.starter.taken);
      continue;
    }
    if (ask?.question) {
      await answerQuestion(guest, ask, ask.question);
      continue;
    }
    if (ask?.loot) {
      await pickLoot(guest);
      continue;
    }
    if (ask?.menu) {
      if ((await browseMenus(guest)) === "stay" || !(await confirmLeaving(guest))) {
        continue;
      }
      break;
    }
    if (guest.hasNews) {
      await announceUnlocks(guest.news.splice(0));
      continue;
    }
    await screen.ask();
    if (guest.hasNews) {
      continue;
    }
    if (guest.asks[0] && hasOwnScreen(guest.asks[0])) {
      continue;
    }
    if (guest.problem || (await confirmLeaving(guest))) {
      break;
    }
  }
  guest.close();
  window.location.assign(window.location.pathname);
}

/** Staying comes first, since "Leave" is all there is to press while the friend is busy. */
async function confirmLeaving({ code, mode }: PvpGuest): Promise<boolean> {
  return !(await confirmChoice(
    mode === "watch"
      ? `Stop watching? You can come back with the code ${code}.`
      : `Leave the room? The run waits until you're back with the code ${code}.`,
    "Stay",
    "Leave",
  ));
}

/** How long a menu stays on screen for the next one to take its place. */
const NEXT_MENU_MS = 1500;

/**
 * Look after the own team in town, one menu after the other.
 * @returns `"leave"` if the player backed out of the first menu
 */
async function browseMenus(guest: PvpGuest): Promise<"stay" | "leave"> {
  let last: ListScreen<number> | null = null;
  let result: "stay" | "leave" = "stay";
  while (guest.asks[0]?.menu) {
    const ask = guest.asks[0];
    const { title, isRoot, tab, tabs, portrait, cursor, status } = guest.asks[0].menu;
    const screen: ListScreen<number> = new ListScreen<number>({
      name: "friend-town",
      title,
      color: 0x2c6888,
      status: () => status,
      ...(portrait ? { portrait } : {}),
      tabs: tabs.map(({ entries, ...rest }) => ({
        ...rest,
        entries: () => entries.map((entry, value) => ({ ...entry, value })),
      })),
    }).openTab(tab, cursor);
    const watch = window.setInterval(() => {
      if (!guest.asks.includes(ask)) {
        screen.dismiss();
      }
    }, 200);
    const answer = screen.ask();
    last?.close();
    last = screen;
    const index = await answer;
    window.clearInterval(watch);
    if (guest.asks.includes(ask)) {
      if (index === null && isRoot) {
        result = "leave";
        break;
      }
      guest.choose(ask, { kind: "entry", tab: screen.openedTab, index });
    }
    const end = Date.now() + NEXT_MENU_MS;
    while (guest.asks.length === 0 && Date.now() < end) {
      await new Promise(resolve => window.setTimeout(resolve, 30));
    }
  }
  last?.close();
  return result;
}

/** Somebody on the road wants to know something from both players. */
async function answerQuestion(guest: PvpGuest, ask: BossAsk, question: Question): Promise<void> {
  const screen = await EncounterScreen.open(question.speaker, ...question.sprites);
  // The other side may go on without an answer.
  const watch = window.setInterval(() => {
    if (!guest.asks.includes(ask)) {
      screen.dismiss();
    }
  }, 500);
  await screen.talk(...(question.before ?? []), question.text);
  const options = question.options.map((option, value) => ({ ...option, value }));
  // With a single option, there was only something to read.
  const index = options.length > 1 ? await screen.pick(question.text, options) : 0;
  window.clearInterval(watch);
  if (guest.asks.includes(ask)) {
    guest.choose(ask, { kind: "answer", index });
  }
  screen.close();
}

/** The first Pokemon of a run for two, out of everything that this player has unlocked. */
async function pickOwnStarter(guest: PvpGuest, ask: BossAsk, taken: SpeciesId | null): Promise<void> {
  const screen = new StarterScreen(globalScene.gameData.pokelocke);
  const starter = await screen.pick();
  if (starter && starter.speciesId === taken) {
    await say("Your friend already has that one. Pick another.");
  } else if (starter) {
    guest.choose(ask, { kind: "starter", ...starter });
  }
  screen.close();
}
