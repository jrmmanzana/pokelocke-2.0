/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Keeps a copy of the whole game in the browser. `service-worker.js` plays from it.

const CACHE = "pokelocke-offline";
const FOLDER = "/offline/";
const INDEX_URL = `${FOLDER}index.json`;
const DOWNLOADS_AT_ONCE = 4;
/** Waits before trying a pack again. Phones lose their connection for a moment all the time. */
const RETRY_MS = [1000, 3000, 8000, 15000];

export interface OfflinePack {
  name: string;
  /** Bytes to download, which is also what it takes up on the phone */
  size: number;
}

export interface OfflineIndex {
  version: string;
  packs: OfflinePack[];
}

/** The copy that is ready to play, if any. */
export async function getInstalledCopy(): Promise<OfflineIndex | null> {
  const response = await (await caches.open(CACHE)).match(INDEX_URL);
  return response ? response.json() : null;
}

/** @returns What the website has now, or `null` without a connection */
export async function getLatestCopy(): Promise<OfflineIndex | null> {
  try {
    const response = await fetch(INDEX_URL, { cache: "no-cache", signal: AbortSignal.timeout(10_000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export function getSize(packs: readonly OfflinePack[]): number {
  return packs.reduce((sum, { size }) => sum + size, 0);
}

/** @returns The packs that still have to be downloaded. A download that was stopped goes on where it was */
export async function getMissingPacks({ packs }: OfflineIndex): Promise<OfflinePack[]> {
  const cache = await caches.open(CACHE);
  const stored = new Set((await cache.keys()).map(({ url }) => new URL(url).pathname));
  return packs.filter(({ name }) => !stored.has(FOLDER + name));
}

/**
 * Download everything that is missing, and only then switch over to it.
 * @param onProgress - Gets the bytes downloaded so far
 * @throws If the connection is gone for too long, the phone is full, or `signal` was used to stop
 */
export async function downloadCopy(
  index: OfflineIndex,
  onProgress: (bytes: number) => void,
  signal: AbortSignal,
): Promise<void> {
  const cache = await caches.open(CACHE);
  const waiting = await getMissingPacks(index);
  // One failure stops the others as well. `AbortSignal.any` would be shorter, but older iPhones do not have it.
  const stop = new AbortController();
  signal.addEventListener("abort", () => stop.abort(signal.reason), { once: true });
  let done = 0;
  const work = async (): Promise<void> => {
    for (let pack = waiting.shift(); pack; pack = waiting.shift()) {
      const data = await downloadPack(pack, stop.signal);
      await cache.put(FOLDER + pack.name, new Response(data));
      done += pack.size;
      onProgress(done);
    }
  };
  try {
    await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, work));
  } catch (error) {
    stop.abort(error);
    throw error;
  }
  signal.throwIfAborted();
  await cache.put(INDEX_URL, new Response(JSON.stringify(index)));
  await tellServiceWorker();

  const wanted = new Set(index.packs.map(({ name }) => FOLDER + name));
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname !== INDEX_URL && !wanted.has(pathname)) {
      await cache.delete(request);
    }
  }
}

export async function deleteCopy(): Promise<void> {
  await caches.delete(CACHE);
  await tellServiceWorker();
}

async function downloadPack({ name, size }: OfflinePack, signal: AbortSignal): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(FOLDER + name, { signal });
      if (!response.ok) {
        throw new Error(`${name}: ${response.status}`);
      }
      const data = await response.arrayBuffer();
      if (data.byteLength !== size) {
        throw new Error(`${name}: ${data.byteLength} bytes instead of ${size}`);
      }
      return data;
    } catch (error) {
      if (signal.aborted || attempt >= RETRY_MS.length) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, RETRY_MS[attempt]));
      signal.throwIfAborted();
    }
  }
}

/** Wait until the service worker has looked at the copy again. */
async function tellServiceWorker(): Promise<void> {
  const { active } = await navigator.serviceWorker.ready;
  await new Promise<void>(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => resolve();
    setTimeout(resolve, 5000);
    active?.postMessage("offline-copy-changed", [port2]);
  });
}
