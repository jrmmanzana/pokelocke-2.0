/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/*
 * Turns the Random Battle sets of Pokemon Showdown into `src/pokelocke/data/competitive-sets.json`.
 *
 * The version below is pinned, so that running this again changes nothing. To update, raise it and run:
 *   npm pack pokemon-showdown@<version> --ignore-scripts && tar xzf pokemon-showdown-*.tgz
 *   node scripts/pokelocke/import-competitive-sets.js <path to the unpacked `package` folder>
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const VERSION = "0.11.11";
const OUTPUT = "src/pokelocke/data/competitive-sets.json";

/** The first of these that has a species provides its sets. */
const GENERATIONS = ["gen9", "gen9baby", "gen8", "gen7", "gen6", "gen5", "gen4"];

/** Moves that trade the user for one of the player's Pokemon, throw it away, or knock out by luck. */
const BANNED_MOVES = new Set([
  "EXPLOSION",
  "SELF_DESTRUCT",
  "MISTY_EXPLOSION",
  "FINAL_GAMBIT",
  "DESTINY_BOND",
  "MEMENTO",
  "HEALING_WISH",
  "LUNAR_DANCE",
  "FISSURE",
  "GUILLOTINE",
  "HORN_DRILL",
  "SHEER_COLD",
]);

/** Useless without Terastallizing, which only aces do. */
const BANNED_ROLES = new Set(["Tera Blast user"]);

const REGIONS = ["ALOLA", "GALAR", "HISUI", "PALDEA"];

const normalize = name => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** @returns {Map<string, number>} The members of an enum in the source code, by name */
function readEnum(file) {
  // Members can be commented out, and do not count then.
  const source = readFileSync(`src/enums/${file}.ts`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const members = new Map();
  let next = 0;
  for (const [, name, value] of source.matchAll(/^ {2}([A-Z][A-Z0-9_]*)(?: = (\d+))?,/gm)) {
    next = value === undefined ? next : Number(value);
    members.set(name, next++);
  }
  return members;
}

/** Showdown writes "ninetalesalola" where the game has ALOLA_NINETALES. */
function getShowdownKey(speciesName) {
  const region = REGIONS.find(prefix => speciesName.startsWith(`${prefix}_`));
  return normalize(region ? speciesName.slice(region.length) + region : speciesName);
}

function main() {
  const [folder] = process.argv.slice(2);
  if (!folder) {
    throw new Error("Pass the path to the unpacked pokemon-showdown package");
  }
  const { version } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
  if (version !== VERSION) {
    throw new Error(`Expected pokemon-showdown ${VERSION}, but found ${version}`);
  }

  const moves = new Map([...readEnum("move-id")].map(([name, id]) => [normalize(name), { name, id }]));
  const abilities = new Map([...readEnum("ability-id")].map(([name, id]) => [normalize(name), id]));
  const sources = GENERATIONS.map(generation => ({
    generation,
    data: JSON.parse(readFileSync(join(folder, "data/random-battles", generation, "sets.json"), "utf8")),
  }));
  const unknown = new Set();

  const convert = ({ role, movepool, abilities: names = [] }) => {
    const known = movepool.flatMap(name => {
      // Hidden Power comes with its type in brackets, and has a random one here
      const move = moves.get(normalize(name));
      if (!move) {
        unknown.add(name);
      }
      return move && !BANNED_MOVES.has(move.name) ? [move.id] : [];
    });
    const ids = names.flatMap(name => abilities.get(normalize(name)) ?? []);
    return { role, moves: known, abilities: ids };
  };

  const species = {};
  for (const [name, id] of readEnum("species-id")) {
    const key = getShowdownKey(name);
    const source = sources.find(({ data }) => data[key]);
    if (!source) {
      continue;
    }
    const { level, sets } = source.data[key];
    const usable = sets
      .filter(({ role }) => !BANNED_ROLES.has(role))
      .map(convert)
      .filter(set => set.moves.length > 0);
    if (usable.length > 0) {
      species[id] = { generation: source.generation, level, sets: usable };
    }
  }

  // One species per line keeps the file small and its changes readable.
  const lines = Object.entries(species).map(([id, entry]) => `    "${id}": ${JSON.stringify(entry)}`);
  writeFileSync(
    OUTPUT,
    `{\n  "source": "pokemon-showdown ${VERSION}",\n  "species": {\n${lines.join(",\n")}\n  }\n}\n`,
  );
  console.log(`${lines.length} species written to ${OUTPUT}`);
  console.log("Not in the game:", [...unknown].join(", ") || "nothing");
}

main();
