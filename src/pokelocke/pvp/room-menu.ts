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
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { PvpGuest } from "#pokelocke/pvp/guest";
import type { PvpHost } from "#pokelocke/pvp/host";
import { cleanRoomCode } from "#pokelocke/pvp/link";
import { pickLoot } from "#pokelocke/pvp/loot-menu";
import type { BossAsk, Question, RoomMode } from "#pokelocke/pvp/protocol";
import { startHosting, stopHosting } from "#pokelocke/pvp/rooms";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { ListScreen } from "#pokelocke/ui/list-screen";
import { choose, confirmChoice, type MenuOption, say } from "#pokelocke/ui/menu";
import { StarterScreen } from "#pokelocke/ui/starter-screen";

/** Whether this build has a relay for rooms: development servers and the hosted version do. */
export const canPlayTogether = isDev || isApp;

const PARAMETER = "room";

function getInviteLink(code: string): string {
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({ [PARAMETER]: code }).toString();
  return url.toString();
}

/** The room that the page address leads to. The address stays as it is, so that a reload leads back there. */
export function getRoomRequest(): string | null {
  return canPlayTogether ? cleanRoomCode(new URL(window.location.href).searchParams.get(PARAMETER)) : null;
}

/**
 * Everything about rooms in the title menu. Resolves once the player is done there.
 * @returns `"start"` if a new run should begin right away
 */
export async function openRoomMenu(): Promise<"start" | null> {
  if (!getPvpHost()) {
    const role = await choose<RoomMode | "guest" | null>("Start a room for your friend, or join theirs.", [
      { label: "Fight side by side", value: "coop" },
      { label: "Friend plays the bosses", value: "boss" },
      { label: "Join with a code", value: "guest" },
      { label: "Back", value: null },
    ]);
    if (role === "guest") {
      await enterCode();
    }
    if (role !== "boss" && role !== "coop") {
      return null;
    }
    startHosting(undefined, undefined, role);
  }
  return manageRoom();
}

type RoomAction = "start" | "copy" | "close" | "refresh" | null;

async function manageRoom(): Promise<"start" | null> {
  const host = getPvpHost()!;
  let isLinkCopied = false;
  while (true) {
    const { isGuestHere } = host;
    const status = isGuestHere
      ? "Your friend is here!"
      : isLinkCopied
        ? "Link copied! Waiting for your friend to open it."
        : "Send your friend the link, and wait for them here.";
    const options: MenuOption<RoomAction>[] = [
      { label: "Copy link", value: "copy" },
      { label: "Close room", value: "close" },
      { label: "Back", value: null },
    ];
    if (isGuestHere) {
      options.unshift({ label: "Start new run", value: "start" });
    }
    const change = watchForFriend(host, isGuestHere);
    const action = await Promise.race([choose(`Room ${host.code}. ${status}`, options), change.promise]);
    change.stop();
    if (action === "refresh") {
      continue;
    }
    if (action === "start") {
      return "start";
    }
    if (action === "copy") {
      const link = getInviteLink(host.code);
      const isCopied = await navigator.clipboard.writeText(link).then(
        () => true,
        () => false,
      );
      isLinkCopied = isCopied;
      if (!isCopied) {
        await say(`Your friend can join with the code ${host.code}.`);
      }
      continue;
    }
    if (action === "close") {
      stopHosting();
    }
    return null;
  }
}

/** Notice when the friend comes or goes while the menu of the room is open. */
function watchForFriend(host: PvpHost, wasHere: boolean): { promise: Promise<"refresh">; stop: () => void } {
  const { ui } = globalScene;
  let timer = 0;
  const promise = new Promise<"refresh">(resolve => {
    timer = window.setInterval(() => {
      // In any other mode, the player has just picked something, or the menu is not there yet.
      if (host.isGuestHere !== wasHere && ui.getMode() === UiMode.OPTION_SELECT && !ui.isTransitioning()) {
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
      if ((await browseMenus(guest)) === "stay" || !(await confirmLeaving(LEAVE_WARNING))) {
        continue;
      }
      break;
    }
    await screen.ask();
    if (guest.asks[0] && hasOwnScreen(guest.asks[0])) {
      continue;
    }
    const warning = guest.mode === "coop" ? LEAVE_WARNING : "Leave the room? The computer can take over.";
    if (guest.problem || (await confirmLeaving(warning))) {
      break;
    }
  }
  guest.close();
  window.location.assign(window.location.pathname);
}

/** Staying comes first, since "Leave" is all there is to press while the friend is busy. */
async function confirmLeaving(warning: string): Promise<boolean> {
  return !(await confirmChoice(warning, "Stay", "Leave"));
}

const LEAVE_WARNING = "Leave the room? Your friend can play for you.";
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
