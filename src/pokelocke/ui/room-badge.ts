/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { Connection } from "#pokelocke/pvp/link";
import { getRoomStatus, type RoomStatus } from "#pokelocke/pvp/room-status";
import { ListScreen } from "#pokelocke/ui/list-screen";
import { TownScreen } from "#pokelocke/ui/town-screen";
import type { PokelockeScreenUiHandler } from "#ui/pokelocke-screen-ui-handler";
import { addTextObject } from "#ui/text";
import { addWindow } from "#ui/ui-theme";

const REFRESH_MS = 250;
const SCREEN = { width: 320, height: 180 };

const LOOKS: Readonly<Record<Connection, { color: number; text: string }>> = {
  here: { color: 0x2c8850, text: "Friend connected" },
  away: { color: 0xb03028, text: "Friend not connected" },
  offline: { color: 0xb07020, text: "No connection. Trying again..." },
};

/** A run with a friend that can be gone back to from the title. */
export interface HomeRoom {
  label: string;
  code: string | null;
  /** The menu entry that leads back */
  button: string;
}

let homeRoom: HomeRoom | null = null;
let badge: Phaser.GameObjects.Container | null = null;
let shown = "";
let timer = 0;

/**
 * Always tell the player whether their friend is connected.
 * @param room - What to say about it on the title screen, where nobody is in a room
 */
export function showConnection(room: HomeRoom | null): void {
  homeRoom = room;
  if (!timer) {
    timer = window.setInterval(refresh, REFRESH_MS);
  }
  refresh();
}

function refresh(): void {
  const { ui } = globalScene;
  const status = getRoomStatus();
  const home = !status && ui.getMode() === UiMode.TITLE ? homeRoom : null;
  const isInTown = isMiddleTaken();
  const key = JSON.stringify([status, home, isInTown]);
  if (key !== shown || (badge && !badge.scene)) {
    shown = key;
    badge?.destroy();
    badge = status ? createBadge(status, isInTown) : home ? createPanel(home) : null;
    if (badge) {
      ui.add(badge);
    }
  }
  if (badge && ui.list.at(-1) !== badge) {
    ui.bringToTop(badge);
  }
}

/** In town, the middle of the top shows the way ahead, and in a shop, it has a button. */
function isMiddleTaken(): boolean {
  const { screen } = globalScene.ui.handlers[UiMode.POKELOCKE_SCREEN] as PokelockeScreenUiHandler;
  return (screen instanceof TownScreen || screen instanceof ListScreen) && screen.isShown;
}

function getLook({ connection, watchers }: RoomStatus): { color: number; text: string } {
  if (watchers === undefined || connection === "offline") {
    return LOOKS[connection];
  }
  // It is fine if nobody is there, so there is no need for alarm.
  return watchers > 0
    ? { color: 0x2c8850, text: `${watchers} watching` }
    : { color: 0x485070, text: "Nobody watching" };
}

/** A small sign at the top of the screen. */
function createBadge(status: RoomStatus, isInTown: boolean): Phaser.GameObjects.Container {
  const { connection, code } = status;
  const { color, text } = getLook(status);
  const label = addTextObject(
    0,
    4.5,
    connection === "away" && !isInTown ? `${text} - Room ${code}` : text,
    TextStyle.MESSAGE,
    {
      fontSize: "40px",
    },
  ).setOrigin(0.5);
  const plate = globalScene.add.rectangle(0, 4.5, label.displayWidth + 8, 9, color).setStrokeStyle(0.5, 0xffffff);
  const x = isInTown ? 250 : SCREEN.width / 2;
  return globalScene.add.container(x, -SCREEN.height, [plate, label]).setName("room-badge");
}

function createPanel({ label, code, button }: HomeRoom): Phaser.GameObjects.Container {
  const lines: [text: string, y: number, size: number][] = [
    [`${label} run${code ? ` - Room ${code}` : ""}`, 12, 60],
    ["Not connected to your friend", 25, 60],
    [`Pick "${button}" to go on.`, 38, 52],
  ];
  const texts = lines.map(([text, y, size]) =>
    addTextObject(66, y, text, TextStyle.WINDOW, { fontSize: `${size}px` }).setOrigin(0.5),
  );
  return globalScene.add.container(6, -72, [addWindow(0, 0, 132, 49), ...texts]).setName("room-badge");
}
