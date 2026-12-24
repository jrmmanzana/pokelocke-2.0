/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { pickSupplies } from "#pokelocke/content/battle-finds";
import { getCoopHost } from "#pokelocke/coop/coop-host";
import { isPartners } from "#pokelocke/coop/owners";
import { introduce } from "#pokelocke/encounters/battle-offer-encounter";
import { createBattleOffer, createDuels, pickGreatPrizes, pickLesserPrize } from "#pokelocke/encounters/battle-offers";
import { addPokelockeBagItem } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import type { Answer } from "#pokelocke/pvp/protocol";
import type { PokelockeNodePlan, PokelockeStepPlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { getItemFrame } from "#pokelocke/ui/icons";
import { withScreen } from "#pokelocke/ui/scene-change";

/** Chance, in percent, that two friends are asked whether they stick together or split up. */
const FORK_CHANCE = 50;
/** How often they are asked again if they want different things, before a coin decides. */
const MAX_ROUNDS = 3;

export type ForkKind = "battle" | "reward";

interface Prize {
  itemId: string;
  quantity: number;
}

interface Speaker {
  screen: EncounterScreen;
  name: string;
  sprites: string[];
}

/** What waits at the end of a node for two friends to decide together, or `null` if it is not that kind of meeting. */
export function pickFork(session: PokelockeSessionData, node: PokelockeNodePlan): ForkKind | null {
  const party = globalScene.getPlayerParty().filter(pokemon => pokemon.isAllowedInBattle());
  // Splitting up takes somebody to fight with on both sides.
  const canSplit = [false, true].every(isFriends => party.some(p => isPartners(p, session) === isFriends));
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-fork`);
  if (!session.coop || !canSplit || picker.nextInt(100) >= FORK_CHANCE) {
    return null;
  }
  return picker.pick<ForkKind>(["battle", "reward"]);
}

export function meetFork(session: PokelockeSessionData, node: PokelockeNodePlan, kind: ForkKind): Promise<void> {
  return kind === "battle" ? meetBlockade(session, node) : meetTreasureHunter(session, node);
}

function describe({ itemId, quantity }: Prize): string {
  return `${getPokelockeItemLabel(itemId)}${quantity > 1 ? ` x${quantity}` : ""}`;
}

function listChoices(prizes: readonly Prize[]): string {
  return prizes.map(describe).join(" or ");
}

function toAnswer(prize: Prize): Answer {
  return {
    label: describe(prize),
    icon: getItemFrame(prize.itemId),
    description: getPokelockeItemDefinition(prize.itemId)?.description ?? "",
  };
}

// #region Asking both

/** Ask both players at the same time. The friend's answer is `null` if they are not there. */
async function askBoth(
  { screen, name, sprites }: Speaker,
  own: { text: string; options: Answer[] },
  partners: { text: string; options: Answer[] } = own,
): Promise<[own: number, partners: number | null]> {
  const getAnswer = getCoopHost()?.askQuestion({ speaker: name, sprites, ...partners });
  // What the options are about takes the place of the question, so that has a page of its own.
  await screen.talk(own.text);
  const index = await screen.pick(own.text, toPicks(own.options));
  if (!getAnswer) {
    return [index, null];
  }
  screen.wait("Your friend is still thinking...");
  return [index, await getAnswer()];
}

/** @returns The place of the option that both want, or that a coin has settled on */
async function agree(speaker: Speaker, text: string, options: Answer[]): Promise<number> {
  let own = { text, options };
  let partners = own;
  let answers: number[] = [];
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const [mine, theirs] = await askBoth(speaker, own, partners);
    if (theirs === null || mine === theirs) {
      return mine;
    }
    answers = [mine, theirs];
    const argue = (other: number) => `Your friend says "${options[other].label}". Talk it over! So, what will it be?`;
    own = { text: argue(theirs), options };
    partners = { text: argue(mine), options };
  }
  const settled = answers[Math.random() < 0.5 ? 0 : 1];
  await speaker.screen.talk(`You two will never agree! I flipped a coin, and it says "${options[settled].label}".`);
  return settled;
}

async function askWhetherToStickTogether(
  speaker: Speaker,
  text: string,
  together: string,
  apart: string,
): Promise<boolean> {
  const options: Answer[] = [
    { label: "Stick together", description: together },
    { label: "Split up", description: apart },
  ];
  return (await agree(speaker, text, options)) === 0;
}

/** Let both decide which of the great prizes they want. */
async function pickTogether(speaker: Speaker, text: string, prizes: readonly Prize[]): Promise<Prize> {
  return prizes.length === 1 ? prizes[0] : prizes[await agree(speaker, text, prizes.map(toAnswer))];
}

// #endregion

/** Two trainers who take on both players at once for something great, or each of them alone for something good. */
async function meetBlockade(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<void> {
  const pair = createBattleOffer(session, node, "duo");
  const { name, spriteKeys: sprites } = introduce(pair.opponent!, session.progress.nextBattleIndex + 1);
  const great = pickGreatPrizes(new SeededPicker(`${session.runSeed}-${node.id}-great`), session);
  const duels = createDuels(session, node, pair, great);

  await withScreen(
    () => EncounterScreen.open(name, ...sprites),
    async screen => {
      const speaker = { screen, name, sprites };
      const count = ({ opponent }: PokelockeStepPlan) => `${opponent!.team.length} Pokemon`;
      const isTogether = await askWhetherToStickTogether(
        speaker,
        "Nobody gets past the two of us without a fight! Will you take us on together, or one on one?",
        `Double battle, ${count(pair)}. You win one great prize: ${listChoices(great)}.`,
        `A single battle each, ${count(duels[0])}, with only your own team. Prizes: ${duels.map(({ prize }) => describe(prize!)).join(" and ")}.`,
      );
      if (isTogether) {
        pair.prize = await pickTogether(speaker, "Which prize do you want to fight for?", great);
      }
      node.steps.push(...(isTogether ? [pair] : duels));
      await screen.talk(isTogether ? "Two against two, then. Get ready!" : "One on one, then. No helping each other!");
    },
  );
}

/** Somebody with a big chest that takes two to open, and two small ones. */
async function meetTreasureHunter(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<void> {
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-treasure`);
  const great = pickGreatPrizes(picker, session);
  const taken: string[] = [];
  const createChest = (): Prize[] => {
    const item = pickLesserPrize(picker, session, great, taken);
    taken.push(item.itemId);
    let supplies = pickSupplies(picker, session.badges);
    while (supplies.itemId === item.itemId) {
      supplies = pickSupplies(picker, session.badges);
    }
    return [item, { ...supplies, quantity: supplies.quantity * 2 }];
  };
  const chests = [createChest(), createChest()];
  const name = "Treasure Hunter";
  const sprites = [picker.pick(["backpacker_m", "backpacker_f"])];

  await withScreen(
    () => EncounterScreen.open(name, ...sprites),
    async screen => {
      const speaker = { screen, name, sprites };
      const isTogether = await askWhetherToStickTogether(
        speaker,
        "I dug up three chests, but I can't carry them all! Take the big one together, or a small one each?",
        `It takes two to open the big one. You get one great thing out of it: ${listChoices(great)}.`,
        "Each of you opens a small one and keeps one of two things. Only you see what is in yours.",
      );
      if (isTogether) {
        const prize = await pickTogether(speaker, "Heave! It is open! Which one do you two take?", great);
        addPokelockeBagItem(session, prize.itemId, prize.quantity);
        globalScene.playSound("item_fanfare");
        await screen.talk(`You two got the ${describe(prize)}! Now decide who gets it.`);
        return;
      }
      const [own, partners] = chests.map(chest => ({
        text: "What do you take out of it?",
        options: chest.map(toAnswer),
      }));
      const [mine, theirs] = await askBoth(speaker, own, partners);
      const picked = [
        chests[0][mine],
        chests[1][theirs ?? (await screen.pick("And what about your friend's chest?", toPicks(partners.options)))],
      ];
      for (const { itemId, quantity } of picked) {
        addPokelockeBagItem(session, itemId, quantity);
      }
      globalScene.playSound("item_fanfare");
      await screen.talk(`You took the ${describe(picked[0])}. Your friend took the ${describe(picked[1])}.`);
    },
  );
}

function toPicks(options: readonly Answer[]) {
  return options.map((option, value) => ({ ...option, value }));
}
