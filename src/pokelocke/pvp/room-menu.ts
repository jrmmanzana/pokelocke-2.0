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
import { cleanRoomCode } from "#pokelocke/pvp/link";
import { pickLoot } from "#pokelocke/pvp/loot-menu";
import type { BossAsk, Question, RoomMode } from "#pokelocke/pvp/protocol";
import { startHosting, stopHosting } from "#pokelocke/pvp/rooms";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { ListScreen } from "#pokelocke/ui/list-screen";
import { choose, confirmChoice, say } from "#pokelocke/ui/menu";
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

/** Everything about rooms in the title menu. Resolves once the player is done there. */
export async function openRoomMenu(): Promise<void> {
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
      return;
    }
    startHosting(undefined, undefined, role);
  }
  await manageRoom();
}

async function manageRoom(): Promise<void> {
  const host = getPvpHost()!;
  while (true) {
    const status = host.isGuestHere ? "Your friend is here!" : "Send your friend the link, then start your run.";
    const action = await choose<"copy" | "close" | null>(`Room ${host.code}. ${status}`, [
      { label: "Copy link", value: "copy" },
      { label: "Close room", value: "close" },
      { label: "Back", value: null },
    ]);
    if (action === "copy") {
      const link = getInviteLink(host.code);
      const isCopied = await navigator.clipboard.writeText(link).then(
        () => true,
        () => false,
      );
      await say(
        isCopied ? "Link copied. It opens the room right away." : `Your friend can join with the code ${host.code}.`,
      );
      continue;
    }
    if (action === "close") {
      stopHosting();
    }
    return;
  }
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
