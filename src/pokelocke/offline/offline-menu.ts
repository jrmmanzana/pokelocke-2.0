/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { isApp } from "#constants/app-constants";
import {
  deleteCopy,
  downloadCopy,
  getInstalledCopy,
  getLatestCopy,
  getMissingPacks,
  getSize,
  type OfflineIndex,
} from "#pokelocke/offline/offline-copy";
import { choose, confirmChoice, say } from "#pokelocke/ui/menu";

/** Only iPhones and iPads get the download. An iPad says that it is a Mac, but no Mac has a touchscreen. */
export function canPlayOffline(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  const isAppleTouch = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return isApp && isAppleTouch && "serviceWorker" in navigator && "caches" in window && "DecompressionStream" in window;
}

/** Whether the game was opened from the Home Screen. */
function isOnHomeScreen(): boolean {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches
  );
}

function formatSize(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

/** Everything about the download: get it, update it or delete it. */
export async function openOfflineMenu(): Promise<void> {
  try {
    const [installed, latest] = await Promise.all([getInstalledCopy(), getLatestCopy()]);
    if (installed) {
      await manageCopy(installed, latest);
    } else if (latest) {
      await offerCopy(latest);
    } else {
      await say("You need a connection to download the game.");
    }
  } catch (error) {
    console.error(error);
    await say("That did not work. Close the game, open it again and try once more.");
  }
}

async function offerCopy(latest: OfflineIndex): Promise<void> {
  // The Home Screen has its own storage, so a copy from a browser tab would be missing there.
  if (
    !isOnHomeScreen()
    && !(await confirmChoice(
      "First tap Share, then Add to Home Screen. Open the game from there and download it there.",
      "Back",
      "Use this tab anyway",
    ).then(isGoingBack => !isGoingBack))
  ) {
    return;
  }
  const size = getSize(await getMissingPacks(latest));
  const isPartlyThere = size < getSize(latest.packs);
  if (
    await confirmChoice(
      isPartlyThere
        ? `Go on with the download? ${formatSize(size)} are left.`
        : `Download the whole game to play offline? It is ${formatSize(size)}, so use Wi-Fi.`,
      "Download",
      "Back",
    )
  ) {
    await runDownload(latest);
  }
}

async function manageCopy(installed: OfflineIndex, latest: OfflineIndex | null): Promise<void> {
  const update = latest && latest.version !== installed.version ? latest : null;
  const updateSize = update ? formatSize(getSize(await getMissingPacks(update))) : "";
  const action = await choose<"update" | "delete" | null>(
    update ? `There is a new version. The update is ${updateSize}.` : "The game is on this phone and works offline.",
    [
      ...(update ? [{ label: "Update", value: "update" as const }] : []),
      { label: "Delete download", value: "delete" },
      { label: "Back", value: null },
    ],
  );
  if (action === "update" && update) {
    await runDownload(update);
  } else if (
    action === "delete"
    && (await confirmChoice("Delete the download? Your saves stay.", "Delete", "Keep it"))
  ) {
    await deleteCopy();
    await say("The download is deleted.");
  }
}

async function runDownload(index: OfflineIndex): Promise<void> {
  // Without this, the browser may delete the copy when the phone is nearly full.
  await navigator.storage?.persist?.().catch(() => false);
  const total = getSize(await getMissingPacks(index));
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) ?? {};
  if (quota !== undefined && usage !== undefined && quota - usage < total) {
    await say(`There is not enough space: the download needs ${formatSize(total)}.`);
    return;
  }

  const stop = new AbortController();
  const describe = (bytes: number) =>
    `Downloading: ${total > 0 ? Math.floor((bytes / total) * 100) : 100}% of ${formatSize(total)}. Keep the game open.`;
  let isFinished = false;
  const stopChoice = choose(describe(0), [{ label: "Stop", value: "stop" as const }]);
  const download = downloadCopy(
    index,
    bytes => {
      if (!isFinished && !stop.signal.aborted) {
        globalScene.ui.getMessageHandler().message.setText(describe(bytes));
      }
    },
    stop.signal,
  ).then(
    () => "done" as const,
    error => {
      console.error(error);
      return "failed" as const;
    },
  );
  const lock = await keepScreenOn();
  const result = await Promise.race([download, stopChoice]);
  isFinished = true;
  lock.release();
  if (result === "stop") {
    stop.abort();
    await download;
    await say("Stopped. What is already here stays, so you can go on later.");
  } else if (result === "done") {
    await say("Done! The game now works without a connection.");
  } else {
    await say("The download stopped. Check your connection and free space, then try again: it goes on from here.");
  }
}

/** A phone that goes to sleep stops the download. The lock is gone whenever the player looks at another app. */
async function keepScreenOn(): Promise<{ release: () => void }> {
  let lock: WakeLockSentinel | null = null;
  const request = async (): Promise<void> => {
    if (document.visibilityState === "visible") {
      lock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
    }
  };
  document.addEventListener("visibilitychange", request);
  await request();
  return {
    release: () => {
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    },
  };
}
