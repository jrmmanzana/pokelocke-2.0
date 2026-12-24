/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { isApp, isDev } from "#constants/app-constants";
import type { PlayerPokemon } from "#field/pokemon";
import { pickEnemyItem } from "#pokelocke/content/enemy-items";
import { getTrainerSpeciesPool } from "#pokelocke/content/species-pools";
import { getCoopHost } from "#pokelocke/coop/coop-host";
import { dealParty, shareStartingBag } from "#pokelocke/coop/owners";
import { shareEarnings } from "#pokelocke/coop/purse";
import { addPokelockeBagItem } from "#pokelocke/items/bag";
import { syncPokelockeHeldItemModifiers } from "#pokelocke/items/held-item-bridge";
import { grantBattlePowers } from "#pokelocke/rules/battle-powers";
import { addTaughtMove } from "#pokelocke/rules/move-pool";
import { grantPowerItems, type PowerGift } from "#pokelocke/rules/power-gifts";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { endsInDoubleBattle, PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { choose, say } from "#pokelocke/ui/menu";
import { PokemonData } from "#system/pokemon-data";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/**
 * Practice runs jump straight to a late challenge with a random team, for trying out its difficulty.
 * They are never saved, and leave through a page reload,
 * so that nothing they change in memory can end up in a real save.
 */

/** Whether this build offers practice: development servers and the hosted version do. */
export const canPractice = isDev || isApp;

export type PracticeGoal = "double" | "gym8" | "elite4";

interface PracticeSetup {
  label: string;
  /** Weakest final evolution on the team, by base stat total. */
  minTotal: number;
  money: number;
  isTarget: (node: PokelockeNodePlan) => boolean;
  bag: readonly [itemId: string, quantity: number][];
}

const SETUPS: Readonly<Record<PracticeGoal, PracticeSetup>> = {
  double: {
    label: "Double Gym",
    minTotal: 440,
    money: 5000,
    isTarget: endsInDoubleBattle,
    bag: [
      ["super-potion", 6],
      ["hyper-potion", 2],
      ["full-heal", 2],
      ["elixir", 1],
    ],
  },
  gym8: {
    label: "Gym 8",
    minTotal: 480,
    money: 8000,
    isTarget: node => node.badgeNumber === 8,
    bag: [
      ["super-potion", 5],
      ["hyper-potion", 4],
      ["full-restore", 1],
      ["full-heal", 3],
      ["elixir", 2],
    ],
  },
  elite4: {
    label: "Elite Four",
    minTotal: 480,
    money: 12000,
    isTarget: node => node.kind === PokelockeNodeKind.ELITE_FOUR,
    bag: [
      ["hyper-potion", 6],
      ["full-restore", 3],
      ["full-heal", 4],
      ["elixir", 3],
    ],
  },
};

/** Held items to swap in, besides those the team already holds. */
const SPARE_ITEMS = ["leftovers", "choice-band", "choice-specs", "choice-scarf", "scope-lens", "lum-berry"];
const PARTY_SIZE = 6;
const BOX_SIZE = 4;

let activeGoal: PracticeGoal | null = null;

export function isPractice(): boolean {
  return activeGoal !== null;
}

/** Allow saving again. The game itself only leaves practice with a page reload, but tests share their state. */
export function endPractice(): void {
  activeGoal = null;
}

/** The practice run that the page address asks for. It is only reported once, so that a reload leads to the title. */
export function takePracticeRequest(): { goal: PracticeGoal; seed: string } | null {
  if (!canPractice) {
    return null;
  }
  const url = new URL(window.location.href);
  const goal = url.searchParams.get("practice");
  const seed = url.searchParams.get("seed") || Math.random().toString(36).slice(2, 10);
  if (goal !== "double" && goal !== "gym8" && goal !== "elite4") {
    return null;
  }
  url.search = "";
  window.history.replaceState(null, "", url);
  return { goal, seed };
}

function openPractice(goal: PracticeGoal, seed = ""): void {
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({ practice: goal, ...(seed ? { seed } : {}) }).toString();
  window.location.assign(url);
}

export async function choosePractice(): Promise<boolean> {
  const goal = await choose<PracticeGoal | null>("Practice with a random team? Nothing in practice is saved.", [
    { label: SETUPS.double.label, value: "double" },
    { label: SETUPS.gym8.label, value: "gym8" },
    { label: SETUPS.elite4.label, value: "elite4" },
    { label: "Back", value: null },
  ]);
  if (goal) {
    openPractice(goal);
  }
  return goal !== null;
}

/**
 * Fill the scene with a practice run that is about to arrive in the town before its challenge.
 * @returns What came with the battle powers of the run
 */
export async function setUpPractice(goal: PracticeGoal, seed: string): Promise<PowerGift[]> {
  activeGoal = goal;
  const setup = SETUPS[goal];
  globalScene.setSeed(seed);
  globalScene.resetSeed();

  const session = createInitialPokelockeSessionData(seed);
  const battles = getPokelockeBattleSequence(session.generatedPlan);
  const start = battles.findIndex(({ node }) => setup.isTarget(node));
  const { node } = battles[start];
  const { nodes } = session.generatedPlan;
  session.progress.nextBattleIndex = start;
  session.progress.settledBattleIndex = start;
  // Nobody is on the road in practice.
  session.progress.metEncounterNodeIds = nodes.map(({ id }) => id);
  const badges = nodes.slice(0, nodes.indexOf(node)).filter(({ badgeNumber }) => badgeNumber !== undefined).length;
  session.badges = badges;
  session.currentLevelCap = node.levelCap;
  globalScene.pokelocke = session;
  globalScene.money = setup.money;

  const picker = new SeededPicker(`${seed}-practice`);
  const families = picker.pickUnique(getTrainerSpeciesPool([], 7, setup.minTotal), PARTY_SIZE + BOX_SIZE);
  session.caughtFamilies.push(...families);
  const team = families.map((speciesId, index) => createMember(speciesId, node.levelCap, index));
  await Promise.all(team.map(pokemon => pokemon.loadAssets(false)));

  const taken = new Set<string>();
  team.forEach((pokemon, index) => {
    if (index >= PARTY_SIZE) {
      session.livingBox.push(new PokemonData(pokemon));
      pokemon.destroy();
      return;
    }
    globalScene.getPlayerParty().push(pokemon);
    const itemId = pickEnemyItem(picker, families[index], badges, taken);
    taken.add(itemId);
    session.heldItemSlots.push({ pokemonId: pokemon.id, itemId });
  });
  if (getCoopHost()) {
    const party = globalScene.getPlayerParty();
    party.splice(0, party.length, ...dealParty(session, party));
    globalScene.money = shareEarnings(setup.money, session);
  }
  // Only the party counts, so that every power can be tried out in the first battle.
  grantBattlePowers(
    session,
    globalScene.getPlayerParty().map(pokemon => pokemon.species.speciesId),
  );
  const gifts = grantPowerItems(session);
  for (const itemId of SPARE_ITEMS) {
    if (!taken.has(itemId)) {
      addPokelockeBagItem(session, itemId, 1);
    }
  }
  for (const [itemId, quantity] of setup.bag) {
    addPokelockeBagItem(session, itemId, quantity);
  }
  shareStartingBag(session);
  syncPokelockeHeldItemModifiers(globalScene);
  return gifts;
}

function createMember(speciesId: number, level: number, index: number): PlayerPokemon {
  let pokemon: PlayerPokemon;
  globalScene.executeWithSeedOffset(() => {
    const species = getPokemonSpecies(getPokemonSpecies(speciesId).getTrainerSpeciesForLevel(level, true));
    pokemon = globalScene.addPlayerPokemon(species, level);
    pokemon.setVisible(false);
    pokemon.generateAndPopulateMoveset();
  }, index + 1);
  const levelMoves = new Set(pokemon!.getLevelMoves(1, true).map(([, moveId]) => moveId));
  for (const { moveId } of pokemon!.moveset) {
    if (!levelMoves.has(moveId)) {
      // Keeps the move available after it is swapped out.
      addTaughtMove(pokemon!, moveId);
    }
  }
  return pokemon!;
}

/** Report how a practice run went, then leave for another one or the title screen. */
export async function finishPractice(isVictory: boolean): Promise<void> {
  const { pokelocke: session } = globalScene;
  if (!session || !activeGoal) {
    return window.location.reload();
  }
  const fallen = session.deathBox.length;
  await say(
    isVictory
      ? `You beat the Champion! Pokemon lost: ${fallen}.`
      : `Your party has fallen. Pokemon lost: ${fallen}. Badges: ${session.badges}.`,
  );
  const next = await choose<"same" | "new" | "title">("Practice again?", [
    { label: "Same team", value: "same" },
    { label: "New team", value: "new" },
    { label: "Title", value: "title" },
  ]);
  if (next === "title") {
    window.location.reload();
  } else {
    openPractice(activeGoal, next === "same" ? session.runSeed : "");
  }
}
