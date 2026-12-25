/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Battle } from "#app/battle";
import { globalScene } from "#app/global-scene";
import { Command } from "#enums/command";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { holdsZCrystal } from "#pokelocke/items/power-items";
import { type BattleFormKind, getBattleForms, hasBattleForm } from "#pokelocke/rules/battle-forms";
import type { BattlePowerId, PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

export interface BattlePower {
  label: string;
  /** What its button in battle says. */
  shortLabel: string;
  /** Frame in the `items` atlas. */
  icon: string;
  description: string;
  command: Command.TERA | Command.MEGA | Command.DYNAMAX | Command.Z_MOVE;
}

/** The special mechanics of the generations. A run gives two of them, rarely three, and each works once per battle. */
export const BATTLE_POWERS: Readonly<Record<BattlePowerId, BattlePower>> = {
  mega: {
    label: "Mega Bracelet",
    shortLabel: "Mega",
    icon: "mega_bracelet",
    description: "Once per battle, a Pokemon that holds its Mega Stone can Mega Evolve until the battle ends.",
    command: Command.MEGA,
  },
  dynamax: {
    label: "Dynamax Band",
    shortLabel: "G-Max",
    icon: "dynamax_band",
    description: "Once per battle, a Pokemon that has eaten Max Mushrooms can Gigantamax until the battle ends.",
    command: Command.DYNAMAX,
  },
  tera: {
    label: "Tera Orb",
    shortLabel: "Tera",
    icon: "tera_orb",
    description: "Once per battle, any Pokemon can Terastallize into its Tera Type until the battle ends.",
    command: Command.TERA,
  },
  zmove: {
    label: "Z-Ring",
    shortLabel: "Z-Move",
    icon: "z_crystal",
    description:
      "Once per battle, a Pokemon that holds a Z-Crystal can turn an attack of that type into a far stronger Z-Move that never misses.",
    command: Command.Z_MOVE,
  },
};

/** The first power comes with this badge, right before leaders start to Terastallize. */
const FIRST_POWER_BADGES = 4;
const SECOND_POWER_BADGES = 7;
/** With the last badge, a few runs get a third one for the league. */
const THIRD_POWER_BADGES = 8;
const THIRD_POWER_CHANCE = 15;

/** Mega Evolution and Gigantamax only come up for players who can use them right away, and are then the likeliest. */
const FORM_WEIGHT = 3;
const UNIVERSAL_WEIGHT = 1;

/** Chance of each power that the player does not have yet, relative to the others. */
export function getBattlePowerWeights(
  owned: readonly BattlePowerId[],
  team: readonly SpeciesId[],
): [power: BattlePowerId, weight: number][] {
  const getFormWeight = (kind: BattleFormKind) =>
    team.some(speciesId => hasBattleForm(speciesId, kind)) ? FORM_WEIGHT : 0;
  const weights: [BattlePowerId, number][] = [
    ["mega", getFormWeight("mega")],
    ["dynamax", getFormWeight("dynamax")],
    ["tera", UNIVERSAL_WEIGHT],
    ["zmove", UNIVERSAL_WEIGHT],
  ];
  return weights.filter(([power, weight]) => weight > 0 && !owned.includes(power));
}

/**
 * Hand over the powers that the run has earned by now.
 * @param team - The species in the party and the box
 * @returns The new ones
 */
export function grantBattlePowers(session: PokelockeSessionData, team: readonly SpeciesId[]): BattlePowerId[] {
  session.battlePowers ??= [];
  const { badges, battlePowers, runSeed } = session;
  const hasThird = new SeededPicker(`${runSeed}-third-power`).nextInt(100) < THIRD_POWER_CHANCE;
  const earned =
    Number(badges >= FIRST_POWER_BADGES)
    + Number(badges >= SECOND_POWER_BADGES)
    + Number(badges >= THIRD_POWER_BADGES && hasThird);
  const granted: BattlePowerId[] = [];
  while (battlePowers.length < earned) {
    const weights = getBattlePowerWeights(battlePowers, team);
    if (weights.length === 0) {
      // What is left needs a form that nobody has. It comes once somebody does.
      break;
    }
    const picker = new SeededPicker(`${runSeed}-power-${battlePowers.length}`);
    const power = picker.pick(weights.flatMap(([id, weight]) => new Array<BattlePowerId>(weight).fill(id)));
    battlePowers.push(power);
    granted.push(power);
  }
  return granted;
}

/** Powers used so far, by battle, so that every battle starts fresh. */
const usedPowers = new WeakMap<Battle, Set<Command>>();

export function markPowerUsed(command: Command): void {
  const used = usedPowers.get(globalScene.currentBattle) ?? new Set();
  usedPowers.set(globalScene.currentBattle, used.add(command));
}

/** The powers that a Pokemon can use this turn, apart from Terastallizing, which the engine keeps track of. */
export function getUsablePowers(pokemon: PlayerPokemon): Command[] {
  const owned = globalScene.pokelocke?.battlePowers ?? [];
  const used = usedPowers.get(globalScene.currentBattle);
  const isTransformed = pokemon.isTerastallized || pokemon.isMega() || pokemon.isMax();
  return owned
    .filter(power => power !== "tera" && !used?.has(BATTLE_POWERS[power].command))
    .filter(power =>
      power === "zmove"
        ? pokemon.getMoveset().some(move => holdsZCrystal(pokemon, move.getMove()))
        : !isTransformed && getBattleForms(pokemon, power === "mega" ? "mega" : "dynamax").length > 0,
    )
    .map(power => BATTLE_POWERS[power].command);
}
