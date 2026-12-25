/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// @ts-nocheck - The types of service workers and of normal pages do not go together in one project.

// Plays the game from the copy that the player has downloaded (see `offline-copy.ts`), if there is one.
// `scripts/deploy/offline-packs.js` puts this file at the top of the website.

const CACHE = "pokelocke-offline";
const INDEX_URL = "/offline/index.json";
/** How long to wait for the newest version of the page before starting the downloaded one. */
const PAGE_TIMEOUT_MS = 4000;
/** Unpacked files are kept in memory up to this size, since files that are needed together are mostly in the same pack. */
const MEMORY_LIMIT = 40_000_000;

const TYPES = {
  css: "text/css; charset=utf-8",
  html: "text/html; charset=utf-8",
  ico: "image/x-icon",
  js: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  otf: "font/otf",
  png: "image/png",
  ttf: "font/ttf",
  wav: "audio/wav",
  webmanifest: "application/manifest+json",
  xml: "application/xml",
};

/** Where each file is, `null` without a complete copy, and `undefined` while that is not known yet. */
let files;
/** @type {Promise<unknown> | null} */
let loading = null;
/** The packs used last, with the latest at the end. */
const memory = new Map();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("message", event => {
  if (event.data === "offline-copy-changed") {
    forget();
    event.waitUntil(getFiles().then(() => event.ports[0]?.postMessage("done")));
  }
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    files === null
    || request.method !== "GET"
    || url.origin !== self.location.origin
    || url.pathname.startsWith("/api/")
    || url.pathname.startsWith("/offline/")
  ) {
    return;
  }
  event.respondWith(answer(request, url));
});

function forget() {
  files = undefined;
  loading = null;
  memory.clear();
}

/** @returns {Promise<Map<string, { pack: object, start: number, size: number }> | null>} */
function getFiles() {
  loading ??= readIndex().then(
    found => {
      files = found;
      return found;
    },
    () => {
      loading = null;
      return null;
    },
  );
  return loading;
}

async function readIndex() {
  const cache = await caches.open(CACHE);
  const response = await cache.match(INDEX_URL);
  if (!response) {
    return null;
  }
  const found = new Map();
  for (const pack of (await response.json()).packs) {
    let start = 0;
    for (const [path, size] of pack.files) {
      found.set(path, { pack, start, size });
      start += size;
    }
  }
  return found;
}

async function answer(request, url) {
  const found = await getFiles();
  if (!found) {
    return fetch(request);
  }
  const isPage = request.mode === "navigate";
  if (isPage) {
    const page = await fetchInTime(request);
    if (page) {
      return page;
    }
  }
  const path = decodeURIComponent(url.pathname).replace(/\/+/g, "/").slice(1);
  const file = found.get(isPage || path === "" ? "index.html" : path);
  if (file) {
    try {
      const pack = await getPack(file.pack);
      return respond(request, path || "index.html", pack.slice(file.start, file.start + file.size), isPage);
    } catch (error) {
      console.error("The downloaded copy is damaged:", path, error);
    }
  }
  return fetch(request);
}

/** @returns The newest page, or `null` if it does not come in time */
async function fetchInTime(request) {
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(resolve, PAGE_TIMEOUT_MS, null);
  });
  const page = fetch(request).then(
    response => (response.ok ? response : null),
    () => null,
  );
  const result = await Promise.race([page, timeout]);
  clearTimeout(timer);
  return result;
}

/** @returns {Promise<ArrayBuffer>} */
function getPack(pack) {
  const known = memory.get(pack.name);
  if (known) {
    memory.delete(pack.name);
    memory.set(pack.name, known);
    return known.data;
  }
  const data = readPack(pack);
  const size = pack.files.reduce((sum, file) => sum + file[1], 0);
  memory.set(pack.name, { data, size });
  data.catch(() => memory.delete(pack.name));

  let total = 0;
  for (const entry of memory.values()) {
    total += entry.size;
  }
  for (const [name, entry] of memory) {
    if (total <= MEMORY_LIMIT || name === pack.name) {
      break;
    }
    memory.delete(name);
    total -= entry.size;
  }
  return data;
}

async function readPack(pack) {
  const cache = await caches.open(CACHE);
  const response = await cache.match(`/offline/${pack.name}`);
  if (!response) {
    throw new Error(`${pack.name} is missing`);
  }
  return pack.gzip
    ? new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
    : response.arrayBuffer();
}

/** Videos on iPhones only play if they can be asked for in parts. */
function respond(request, path, data, isPage) {
  const headers = {
    "Content-Type": isPage ? TYPES.html : (TYPES[path.split(".").pop().toLowerCase()] ?? "application/octet-stream"),
    "Accept-Ranges": "bytes",
  };
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range) {
    return new Response(data, { headers: { ...headers, "Content-Length": `${data.byteLength}` } });
  }
  const start = Number(range[1]);
  const end = Math.min(range[2] ? Number(range[2]) : Number.POSITIVE_INFINITY, data.byteLength - 1);
  if (start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${data.byteLength}` } });
  }
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      ...headers,
      "Content-Length": `${end - start + 1}`,
      "Content-Range": `bytes ${start}-${end}/${data.byteLength}`,
    },
  });
}
