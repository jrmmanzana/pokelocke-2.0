/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Puts the whole game into a few large files that a phone can download to play offline.
// Usage: node scripts/deploy/offline-packs.js <ffmpeg> [dist folder]
// Names come from the contents, so after an update, a phone only downloads the packs that have changed.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";

const PACK_SIZE = 4_000_000;
/** Half of what the website has. */
const MUSIC_OPTIONS = ["-map", "0:a", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "64k", "-ar", "32000"];
const MUSIC_FOLDER = "audio/bgm/";
const EXTENSIONS = /\.(css|html|ico|js|json|m4a|mp3|mp4|otf|png|ttf|wav|webmanifest|xml)$/i;
/** Only English is included. */
const EXCLUDED = /^(offline\/|service-worker\.js$|LICENSES\/|locales\/(?!en\/))/;

/**
 * Files that change together or look alike go together. The first match counts.
 * @type {[name: string, pattern: RegExp][]}
 */
const GROUPS = [
  ["code", /^(index\.html$|assets\/)/],
  ["text", /^locales\//],
  ["music", /^audio\/bgm\//],
  ["sound", /^audio\//],
  ["moves", /^battle-anims\//],
  ["sprite-data", /^images\/pokemon\/.*\.json$/],
  ["sprites", /^images\/pokemon\//],
  ["art", /./],
];

const [ffmpeg, dist = "dist"] = process.argv.slice(2);
if (!ffmpeg) {
  throw new Error("Usage: node scripts/deploy/offline-packs.js <ffmpeg> [dist folder]");
}

/** @type {string[]} */
const files = fs
  .readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => path.relative(dist, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, "/"))
  .filter(file => EXTENSIONS.test(file) && !EXCLUDED.test(file))
  .sort();

const musicDir = fs.mkdtempSync(path.join(os.tmpdir(), "pokelocke-music-"));
const music = files.filter(file => file.startsWith(MUSIC_FOLDER));
await encodeMusic(music);

const outDir = path.join(dist, "offline");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir);

/** @type {{ name: string, size: number, gzip: boolean, files: [string, number][] }[]} */
const packs = [];
for (const [group] of GROUPS) {
  /** @type {[string, Buffer][]} */
  let batch = [];
  let size = 0;
  for (const file of files.filter(name => GROUPS.find(([, pattern]) => pattern.test(name))?.[0] === group)) {
    const data = fs.readFileSync(file.startsWith(MUSIC_FOLDER) ? getMusicPath(file) : path.join(dist, file));
    if (size > 0 && size + data.length > PACK_SIZE) {
      writePack(group, batch);
      batch = [];
      size = 0;
    }
    batch.push([file, data]);
    size += data.length;
  }
  if (batch.length > 0) {
    writePack(group, batch);
  }
}

const version = hash(packs.map(pack => pack.name).join());
fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify({ version, packs }));
fs.copyFileSync("src/pokelocke/offline/service-worker.js", path.join(dist, "service-worker.js"));
fs.rmSync(musicDir, { recursive: true });

const total = packs.reduce((sum, pack) => sum + pack.size, 0);
console.log(`Offline copy ${version}: ${files.length} files in ${packs.length} packs, ${(total / 1e6).toFixed(1)} MB`);

/**
 * @param {string} group
 * @param {[string, Buffer][]} batch
 */
function writePack(group, batch) {
  const plain = Buffer.concat(batch.map(([, data]) => data));
  const zipped = gzipSync(plain, { level: 9 });
  const gzip = zipped.length < plain.length * 0.95;
  const data = gzip ? zipped : plain;
  const name = `${group}-${hash(data)}.pack`;
  fs.writeFileSync(path.join(outDir, name), data);
  packs.push({ name, size: data.length, gzip, files: batch.map(([file, { length }]) => [file, length]) });
}

/** @param {string | Buffer} data */
function hash(data) {
  return createHash("sha256").update(data).digest("hex").slice(0, 16);
}

/** @param {string} file */
function getMusicPath(file) {
  return path.join(musicDir, file.slice(MUSIC_FOLDER.length).replaceAll("/", "__"));
}

/** @param {string[]} tracks */
async function encodeMusic(tracks) {
  const run = promisify(execFile);
  const waiting = [...tracks];
  const work = async () => {
    for (let file = waiting.pop(); file; file = waiting.pop()) {
      const options = ["-loglevel", "error", "-y", "-i", path.join(dist, file), ...MUSIC_OPTIONS];
      await run(ffmpeg, [...options, "-fflags", "+bitexact", getMusicPath(file)]);
    }
  };
  await Promise.all(Array.from({ length: os.availableParallelism() }, work));
}
