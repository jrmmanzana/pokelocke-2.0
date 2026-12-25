/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves } from "#data/data-lists";
import type { PlayerPokemon } from "#field/pokemon";
import { holdBackHyperPotions } from "#pokelocke/content/supply-limits";
import { decide, decideAsOwner, letFriendMakeRoom, tellFriend } from "#pokelocke/coop/deciding";
import { meetFork, pickFork } from "#pokelocke/coop/fork";
import { addFind } from "#pokelocke/coop/loot";
import { isCoop, isPartners, isUpToFriend } from "#pokelocke/coop/owners";
import { haggleTogether } from "#pokelocke/coop/peddler";
import { getJointMoney } from "#pokelocke/coop/purse";
import { meetChallenger } from "#pokelocke/encounters/battle-offer-encounter";
import {
  getOtherAbilities,
  getRichGift,
  getTutorMoves,
  pickPeddlerItems,
  pickVeteranItems,
} from "#pokelocke/encounters/encounter-gifts";
import { pickRoadEncounter } from "#pokelocke/encounters/encounter-plan";
import { askFavor, isReturning, meetReturning, pickFavor } from "#pokelocke/encounters/favors";
import { meetBreeder, meetProfessor, needsBreeder } from "#pokelocke/encounters/helpers";
import { meetTrader } from "#pokelocke/encounters/trader";
import { addPokelockeBagItem } from "#pokelocke/items/bag";
import {
  describeEvolutions,
  getItemEvolution,
  getMissingEvolutionItems,
  useEvolutionItem,
} from "#pokelocke/items/evolution-items";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { addTaughtMove } from "#pokelocke/rules/move-pool";
import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import { peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, RoadEncounterId } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { openMoves } from "#pokelocke/town/pc-visit";
import { healParty } from "#pokelocke/town/pokemon-center";
import type { TownVisitResult } from "#pokelocke/town/town-visit";
import { type EncounterOption, EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { describePokemon, formatPrice } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";
import { withScreen } from "#pokelocke/ui/scene-change";

/** Choosing a stone is fun, choosing from a dozen is not. */
const MAX_STONES = 4;

interface Meeting {
  session: PokelockeSessionData;
  screen: EncounterScreen;
  picker: SeededPicker;
}

interface Person {
  name: string;
  /** Trainer sprites, one of which is picked. */
  sprites: readonly string[];
  /** Whether meeting them would do the player any good right now. */
  isUseful: (session: PokelockeSessionData) => boolean;
  /** @returns `"left"` if the road has to make way for an evolution */
  meet: (meeting: Meeting) => Promise<TownVisitResult>;
}

const PEOPLE: Readonly<Record<RoadEncounterId, Person>> = {
  stoneCollector: {
    name: "Stone Collector",
    sprites: ["hiker"],
    isUseful: session => getMissingEvolutionItems(session).length > 0,
    meet: meetStoneCollector,
  },
  richKid: { name: "Rich Kid", sprites: ["rich_kid_m", "rich_kid_f"], isUseful: () => true, meet: meetRichKid },
  moveTutor: {
    name: "Move Tutor",
    sprites: ["black_belt_m", "black_belt_f"],
    isUseful: () => globalScene.getPlayerParty().some(pokemon => getTutorMoves(pokemon).length > 0),
    meet: meetMoveTutor,
  },
  veteran: { name: "Veteran", sprites: ["veteran_m", "veteran_f"], isUseful: () => true, meet: meetVeteran },
  abilityExpert: {
    name: "Ability Expert",
    sprites: ["psychic_m", "psychic_f"],
    isUseful: () => globalScene.getPlayerParty().some(pokemon => getOtherAbilities(pokemon).length > 0),
    meet: meetAbilityExpert,
  },
  trader: {
    name: "Trader",
    sprites: ["backpacker_m", "backpacker_f"],
    isUseful: () => globalScene.getPlayerParty().length > 1,
    meet: async ({ session, screen, picker }) => {
      await meetTrader(session, screen, picker);
      return "stay";
    },
  },
  peddler: {
    name: "Peddler",
    sprites: ["clerk_m", "clerk_f"],
    isUseful: session => getJointMoney(session) >= 1000,
    meet: meetPeddler,
  },
  nurse: {
    name: "Nurse",
    sprites: ["doctor_f"],
    // There is a Pokemon Center in every town.
    isUseful: session =>
      !peekNextPokelockeBattle(session)?.node.townBefore && globalScene.getPlayerParty().some(isWorn),
    meet: meetNurse,
  },
};

function isWorn(pokemon: PlayerPokemon): boolean {
  return pokemon.hp < pokemon.getMaxHp() || !!pokemon.status || pokemon.moveset.some(move => move.ppUsed > 0);
}

/**
 * Deal with whoever waits at the end of a node.
 * @returns `"left"` if the road has to make way for an evolution
 */
export async function meetAtEndOf(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<TownVisitResult> {
  const result = await meetWhoWaits(session, node);
  session.progress.metEncounterNodeIds ??= [];
  session.progress.metEncounterNodeIds.push(node.id);
  return result;
}

async function meetWhoWaits(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<TownVisitResult> {
  const isRescued = needsBreeder(session);
  if (isRescued) {
    await meetBreeder(session);
  }
  if (isReturning(node.encounter)) {
    // Whatever happens, people keep their promises.
    await meetReturning(session, node.encounter);
    return "stay";
  }
  if (isRescued) {
    return "stay";
  }
  if (node.encounter === "professor") {
    await meetProfessor(session);
    return "stay";
  }
  const favor = node.encounter === "favor" ? pickFavor(session, node) : null;
  if (favor) {
    await askFavor(session, node, favor);
    return "stay";
  }
  const fork = pickFork(session, node);
  if (fork) {
    await meetFork(session, node, fork);
    return "stay";
  }
  if (node.encounter !== "trainer" && node.encounter !== "duo") {
    const id = pickRoadEncounter(session, node, candidate => PEOPLE[candidate].isUseful(session));
    if (id) {
      return meetOnTheRoad(session, node, id);
    }
  }
  await meetChallenger(session, node, node.encounter === "duo" ? "duo" : "trainer");
  return "stay";
}

export async function meetOnTheRoad(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  id: RoadEncounterId,
): Promise<TownVisitResult> {
  session.progress.roadEncounters ??= [];
  session.progress.roadEncounters.push({ nodeId: node.id, id });
  return meetPerson(session, node, PEOPLE[id]);
}

function meetPerson(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  { name, sprites, meet }: Person,
): Promise<TownVisitResult> {
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-${name}`);
  return withScreen(
    () => EncounterScreen.open(name, picker.pick(sprites)),
    async screen => {
      const result = await meet({ session, screen, picker });
      tellFriend(screen);
      return result;
    },
  );
}

function receive(): void {
  globalScene.playSound("item_fanfare");
}

function describeItem(itemId: string): string {
  return getPokelockeItemDefinition(itemId)!.description;
}

// #region Gifts

async function meetStoneCollector({ session, screen, picker }: Meeting): Promise<TownVisitResult> {
  await screen.talk("Phew! My bag is so full of stones that I can barely walk.");
  const itemId = await decide(
    screen,
    "Do me a favor and take one off my hands!",
    picker.pickUnique(getMissingEvolutionItems(session), MAX_STONES).map(candidate => ({
      label: getPokelockeItemLabel(candidate),
      value: candidate,
      icon: getItemFrame(candidate),
      description: describeEvolutions(candidate),
    })),
  );
  addFind(session, itemId, 1);
  receive();
  const label = getPokelockeItemLabel(itemId);
  await screen.talk(`You received the ${label}!`);

  // Two friends have to settle first who gets it.
  const candidates = session.coop
    ? []
    : globalScene.getPlayerParty().filter(pokemon => getItemEvolution(pokemon, itemId));
  if (candidates.length === 0) {
    return "stay";
  }
  const pokemon = await screen.pick<PlayerPokemon | null>(`Go on, use the ${label}! I want to see this.`, [
    ...candidates.map(toOption),
    { label: "Keep it for later", value: null },
  ]);
  return pokemon && useEvolutionItem(session, pokemon, itemId) ? "left" : "stay";
}

async function meetRichKid({ session, screen }: Meeting): Promise<TownVisitResult> {
  const amount = getRichGift(session.badges);
  await screen.talk(
    "You are walking? On foot? How dreadful!",
    "Here, this is just my allowance for today. Buy yourself something nice.",
  );
  const share = globalScene.addMoney(amount);
  receive();
  await screen.talk(`You ${session.coop ? "each " : ""}received ${formatPrice(share)}!`);
  return "stay";
}

async function meetVeteran({ session, screen, picker }: Meeting): Promise<TownVisitResult> {
  await screen.talk("I have been where you are going. I lost more friends there than I care to count.");
  const itemId = await decide(
    screen,
    "I am done fighting. One of these may keep yours alive.",
    pickVeteranItems(picker, session).map(candidate => ({
      label: getPokelockeItemLabel(candidate),
      value: candidate,
      icon: getItemFrame(candidate),
      description: describeItem(candidate),
    })),
  );
  addFind(session, itemId, 1);
  receive();
  await screen.talk(`You received the ${getPokelockeItemLabel(itemId)}!`, "Do not let it gather dust.");
  return "stay";
}

async function meetNurse({ session, screen }: Meeting): Promise<TownVisitResult> {
  await screen.talk("Your Pokemon look exhausted! Hold still, this will only take a moment.");
  healParty();
  const { badges, runSeed } = session;
  const { itemId: potion } =
    badges < 5
      ? holdBackHyperPotions({ itemId: "hyper-potion", quantity: 2 }, badges, `${runSeed}-nurse`)
      : { itemId: "max-potion" };
  addFind(session, potion, 2);
  globalScene.playSound("se/restore");
  await screen.talk("Your party is back in perfect shape!", `And take these: ${getPokelockeItemLabel(potion)} x2.`);
  return "stay";
}

// #endregion
// #region Services

function toOption(pokemon: PlayerPokemon): EncounterOption<PlayerPokemon> {
  return { label: describePokemon(pokemon), value: pokemon, species: pokemon.species.speciesId };
}

/** Ask for a Pokemon and then for what to do with it, with a way back from the second question to the first. */
async function pickForPokemon<T>(
  screen: EncounterScreen,
  question: string,
  candidates: readonly PlayerPokemon[],
  followUp: (pokemon: PlayerPokemon) => string,
  getOptions: (pokemon: PlayerPokemon) => EncounterOption<T>[],
): Promise<{ pokemon: PlayerPokemon; value: T } | null> {
  while (true) {
    const pokemon = await decide<PlayerPokemon | null>(screen, question, [
      ...candidates.map(toOption),
      { label: "No, thanks", value: null },
    ]);
    if (!pokemon) {
      // It may have been a slip, and there is no second chance.
      if (isCoop() || (await screen.pick("Are you sure? I will not be here when you come back.", LEAVE_OPTIONS))) {
        return null;
      }
      continue;
    }
    const choice = await decideAsOwner<{ value: T } | null>(screen, isPartners(pokemon), followUp(pokemon), [
      ...getOptions(pokemon).map(option => ({ ...option, value: { value: option.value } })),
      { label: "Back", value: null },
    ]);
    if (choice) {
      return { pokemon, value: choice.value };
    }
  }
}

const LEAVE_OPTIONS: readonly EncounterOption<boolean>[] = [
  { label: "Move on", value: true },
  { label: "Wait", value: false },
];

async function meetMoveTutor({ session, screen }: Meeting): Promise<TownVisitResult> {
  await screen.talk(
    "Hah! I can tell a good fighter when I see one. Let me teach one of your Pokemon a move, for free!",
  );
  const lesson = await pickForPokemon(
    screen,
    "Who wants to learn?",
    globalScene.getPlayerParty().filter(pokemon => getTutorMoves(pokemon).length > 0),
    pokemon => `What should I teach ${pokemon.getNameToRender()}?`,
    pokemon =>
      getTutorMoves(pokemon).map(moveId => {
        const { name, type, power, accuracy, effect } = allMoves[moveId];
        const numbers = power > 0 ? `Power ${power}, accuracy ${accuracy > 0 ? accuracy : "---"}. ` : "";
        return { label: name, value: moveId, type, description: `${numbers}${effect}` };
      }),
  );
  if (!lesson) {
    await screen.talk("Suit yourself!");
    return "stay";
  }
  const { pokemon, value: moveId } = lesson;
  addTaughtMove(pokemon, moveId);
  receive();
  await screen.talk(`${pokemon.getNameToRender()} can now use ${allMoves[moveId].name}! Make room for it.`);
  if (isUpToFriend(pokemon)) {
    await letFriendMakeRoom(screen, pokemon, moveId);
  } else {
    await openMoves(session, pokemon, [moveId]);
  }
  return "stay";
}

async function meetAbilityExpert({ screen }: Meeting): Promise<TownVisitResult> {
  await screen.talk("I sense a hidden talent in your team. I can bring out another ability in one of your Pokemon.");
  const change = await pickForPokemon(
    screen,
    "Whose ability should I change?",
    globalScene.getPlayerParty().filter(pokemon => getOtherAbilities(pokemon).length > 0),
    pokemon => `${pokemon.getNameToRender()} has ${pokemon.getAbility().name}: ${pokemon.getAbility().description}`,
    pokemon =>
      getOtherAbilities(pokemon).map(({ index, abilityId }) => ({
        label: allAbilities[abilityId].name,
        value: index,
        description: `${allAbilities[abilityId].name}: ${allAbilities[abilityId].description}`,
      })),
  );
  if (!change) {
    await screen.talk("Then it was not meant to be.");
    return "stay";
  }
  const { pokemon, value: index } = change;
  pokemon.abilityIndex = index;
  globalScene.playSound("se/restore");
  await screen.talk(`${pokemon.getNameToRender()} now has ${pokemon.getAbility().name}!`);
  return "stay";
}

async function meetPeddler({ session, screen, picker }: Meeting): Promise<TownVisitResult> {
  await screen.talk("Psst! No rent, no staff, no taxes. My prices beat every Pokemart!");
  const stock = pickPeddlerItems(picker, session);
  if (session.coop) {
    await haggleTogether(session, screen, stock);
    await screen.talk("Pleasure doing business. You never saw me!");
    return "stay";
  }
  let message = "What will it be?";
  while (stock.length > 0) {
    const choice = await screen.pick<(typeof stock)[number] | null>(
      `${message} You have ${formatPrice(globalScene.money)}.`,
      [
        ...stock.map(offer => ({
          label: getPokelockeItemLabel(offer.itemId),
          value: offer,
          icon: getItemFrame(offer.itemId),
          detail: formatPrice(offer.price),
          description: describeItem(offer.itemId),
          dimmed: globalScene.money < offer.price,
        })),
        { label: "Leave", value: null },
      ],
    );
    if (!choice) {
      break;
    }
    if (globalScene.money < choice.price) {
      message = "Come on, that is not enough.";
      continue;
    }
    globalScene.money -= choice.price;
    globalScene.updateMoneyText();
    addPokelockeBagItem(session, choice.itemId, 1);
    stock.splice(stock.indexOf(choice), 1);
    globalScene.playSound("se/buy");
    message = `The ${getPokelockeItemLabel(choice.itemId)} is yours! Anything else?`;
  }
  await screen.talk("Pleasure doing business. You never saw me!");
  return "stay";
}

// #endregion
