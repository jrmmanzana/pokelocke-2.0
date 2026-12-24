/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { pickSupplies } from "#pokelocke/content/battle-finds";
import { agree, askBoth, toPicks } from "#pokelocke/coop/deciding";
import { addFind } from "#pokelocke/coop/loot";
import { isPartners } from "#pokelocke/coop/owners";
import { introduce } from "#pokelocke/encounters/battle-offer-encounter";
import { createBattleOffer, createDuels, pickGreatPrizes, pickLesserPrize } from "#pokelocke/encounters/battle-offers";
import { addPokelockeBagItem, asPartner } from "#pokelocke/items/bag";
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

export type ForkKind = "battle" | "reward";

interface Prize {
  itemId: string;
  quantity: number;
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

async function askWhetherToStickTogether(
  screen: EncounterScreen,
  text: string,
  together: string,
  apart: string,
): Promise<boolean> {
  const options: Answer[] = [
    { label: "Stick together", description: together },
    { label: "Split up", description: apart },
  ];
  return (await agree(screen, text, options)) === 0;
}

/** Let both decide which of the great prizes they want. */
async function pickTogether(screen: EncounterScreen, text: string, prizes: readonly Prize[]): Promise<Prize> {
  return prizes.length === 1 ? prizes[0] : prizes[await agree(screen, text, prizes.map(toAnswer))];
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
      const count = ({ opponent }: PokelockeStepPlan) => `${opponent!.team.length} Pokemon`;
      const isTogether = await askWhetherToStickTogether(
        screen,
        "Nobody gets past the two of us without a fight! Will you take us on together, or one on one?",
        `Double battle, ${count(pair)}. You win one great prize: ${listChoices(great)}.`,
        `A single battle each, ${count(duels[0])}, with only your own team. Prizes: ${duels.map(({ prize }) => describe(prize!)).join(" and ")}.`,
      );
      if (isTogether) {
        pair.prize = await pickTogether(screen, "Which prize do you want to fight for?", great);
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
      const isTogether = await askWhetherToStickTogether(
        screen,
        "I dug up three chests, but I can't carry them all! Take the big one together, or a small one each?",
        `It takes two to open the big one. You get one great thing out of it: ${listChoices(great)}.`,
        "Each of you opens a small one and keeps one of two things. Only you see what is in yours.",
      );
      if (isTogether) {
        const prize = await pickTogether(screen, "Heave! It is open! Which one do you two take?", great);
        addFind(session, prize.itemId, prize.quantity);
        globalScene.playSound("item_fanfare");
        await screen.talk(`You two got the ${describe(prize)}! You can decide who gets it before you move on.`);
        return;
      }
      const [own, partners] = chests.map(chest => ({
        text: "What do you take out of it?",
        options: chest.map(toAnswer),
      }));
      const [mine, theirs] = await askBoth(screen, own, partners);
      const picked = [
        chests[0][mine],
        chests[1][theirs ?? (await screen.pick("And what about your friend's chest?", toPicks(partners.options)))],
      ];
      addPokelockeBagItem(session, picked[0].itemId, picked[0].quantity);
      addPokelockeBagItem(asPartner(session), picked[1].itemId, picked[1].quantity);
      globalScene.playSound("item_fanfare");
      await screen.talk(`You took the ${describe(picked[0])}. Your friend took the ${describe(picked[1])}.`);
    },
  );
}
