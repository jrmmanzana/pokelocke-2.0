/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves } from "#data/data-lists";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import {
  getOtherAbilities,
  getRichGift,
  getTutorMoves,
  pickGiftStarters,
  pickPeddlerItems,
  pickVeteranItems,
} from "#pokelocke/encounters/encounter-gifts";
import { pickRoadEncounter } from "#pokelocke/encounters/encounter-plan";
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
import type { PokelockeSessionData, RoadEncounterId } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { openMoves } from "#pokelocke/town/pc-visit";
import { healParty } from "#pokelocke/town/pokemon-center";
import type { TownVisitResult } from "#pokelocke/town/town-visit";
import { type EncounterOption, EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { describePokemon, formatPrice } from "#pokelocke/ui/format";
import { getItemFrame } from "#pokelocke/ui/icons";
import { waitForFade } from "#pokelocke/ui/menu";
import { PokemonData } from "#system/pokemon-data";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const MAX_MOVES = 4;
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
  isUseful: (session: PokelockeSessionData, node: PokelockeNodePlan) => boolean;
  /** @returns `"left"` if the road has to make way for an evolution */
  meet: (meeting: Meeting) => Promise<TownVisitResult>;
}

const PEOPLE: Readonly<Record<RoadEncounterId, Person>> = {
  professor: {
    name: "Professor",
    sprites: ["scientist_m", "scientist_f"],
    isUseful: () => true,
    meet: meetProfessor,
  },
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
  peddler: {
    name: "Peddler",
    sprites: ["backpacker_m", "backpacker_f"],
    isUseful: () => globalScene.money >= 1000,
    meet: meetPeddler,
  },
  nurse: {
    name: "Nurse",
    sprites: ["doctor_f"],
    // There is a Pokemon Center in every town.
    isUseful: (_, node) => !node.townBefore && globalScene.getPlayerParty().some(isWorn),
    meet: meetNurse,
  },
};

function isWorn(pokemon: PlayerPokemon): boolean {
  return pokemon.hp < pokemon.getMaxHp() || !!pokemon.status || pokemon.moveset.some(move => move.ppUsed > 0);
}

/**
 * See whether somebody is waiting on the way to a place, and deal with them.
 * @returns `"left"` if the road has to make way for an evolution
 */
export async function travelTowards(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<TownVisitResult> {
  const id = pickRoadEncounter(session, node, candidate => PEOPLE[candidate].isUseful(session, node));
  return id ? meetOnTheRoad(session, node, id) : "stay";
}

export async function meetOnTheRoad(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  id: RoadEncounterId,
): Promise<TownVisitResult> {
  session.progress.roadEncounters ??= [];
  session.progress.roadEncounters.push({ nodeId: node.id, id });

  const { ui } = globalScene;
  const { name, sprites, meet } = PEOPLE[id];
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-${id}`);
  await waitForFade();
  await ui.fadeOut(300);
  const screen = await EncounterScreen.open(name, picker.pick(sprites));
  await ui.fadeIn(300);
  const result = await meet({ session, screen, picker });
  await ui.fadeOut(300);
  screen.close();
  await ui.fadeIn(300);
  return result;
}

function receive(): void {
  globalScene.playSound("item_fanfare");
}

function describeItem(itemId: string): string {
  return getPokelockeItemDefinition(itemId)!.description;
}

// #region Gifts

async function meetProfessor({ session, screen, picker }: Meeting): Promise<TownVisitResult> {
  await screen.talk(
    "Oh, a challenger! You are doing this with hardly any Pokemon? That is brave. Or foolish.",
    "I raised these three for my research. One of them should go with you.",
  );
  const speciesId = await screen.pick(
    "Which one would you like?",
    pickGiftStarters(picker, session.caughtFamilies).map<EncounterOption<SpeciesId>>(candidate => {
      const species = getPokemonSpecies(candidate);
      return {
        label: species.getName(),
        value: candidate,
        species: candidate,
        description: `${species.getName()}, with ${allAbilities[species.ability1].name}: ${allAbilities[species.ability1].description}`,
      };
    }),
  );
  const { name, isInBox } = await joinTeam(session, speciesId);
  receive();
  await screen.talk(
    `You received ${name}!${isInBox ? " Your party is full, so it is waiting in the box." : ""}`,
    `Take good care of ${name}!`,
  );
  return "stay";
}

/** Add a new Pokemon that is about as strong as the rest of the team. */
async function joinTeam(
  session: PokelockeSessionData,
  speciesId: SpeciesId,
): Promise<{ name: string; isInBox: boolean }> {
  const party = globalScene.getPlayerParty();
  const level = Math.max(...party.map(pokemon => pokemon.level), globalScene.gameMode.getStartingLevel());
  const pokemon = globalScene.addPlayerPokemon(getPokemonSpecies(speciesId), level, 0);
  pokemon.setVisible(false);
  // Player Pokemon are created without moves
  const moves = new Set(pokemon.getLevelMoves(1, true).map(([, moveId]) => moveId));
  pokemon.moveset = [...moves].slice(-MAX_MOVES).map(moveId => new PokemonMove(moveId));
  session.caughtFamilies.push(speciesId);
  const name = pokemon.getNameToRender();
  if (party.length >= PLAYER_PARTY_MAX_SIZE) {
    session.livingBox.push(new PokemonData(pokemon));
    pokemon.destroy();
    return { name, isInBox: true };
  }
  await pokemon.loadAssets();
  party.push(pokemon);
  return { name, isInBox: false };
}

async function meetStoneCollector({ session, screen, picker }: Meeting): Promise<TownVisitResult> {
  await screen.talk("Phew! My bag is so full of stones that I can barely walk.");
  const itemId = await screen.pick(
    "Do me a favor and take one off my hands!",
    picker.pickUnique(getMissingEvolutionItems(session), MAX_STONES).map(candidate => ({
      label: getPokelockeItemLabel(candidate),
      value: candidate,
      icon: getItemFrame(candidate),
      description: describeEvolutions(candidate),
    })),
  );
  addPokelockeBagItem(session, itemId, 1);
  receive();
  const label = getPokelockeItemLabel(itemId);
  await screen.talk(`You received the ${label}!`);

  const candidates = globalScene.getPlayerParty().filter(pokemon => getItemEvolution(pokemon, itemId));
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
  globalScene.addMoney(amount);
  receive();
  await screen.talk(`You received ${formatPrice(amount)}!`);
  return "stay";
}

async function meetVeteran({ session, screen, picker }: Meeting): Promise<TownVisitResult> {
  await screen.talk("I have been where you are going. I lost more friends there than I care to count.");
  const itemId = await screen.pick(
    "I am done fighting. One of these may keep yours alive.",
    pickVeteranItems(picker, session).map(candidate => ({
      label: getPokelockeItemLabel(candidate),
      value: candidate,
      icon: getItemFrame(candidate),
      description: describeItem(candidate),
    })),
  );
  addPokelockeBagItem(session, itemId, 1);
  receive();
  await screen.talk(`You received the ${getPokelockeItemLabel(itemId)}!`, "Do not let it gather dust.");
  return "stay";
}

async function meetNurse({ session, screen }: Meeting): Promise<TownVisitResult> {
  await screen.talk("Your Pokemon look exhausted! Hold still, this will only take a moment.");
  healParty();
  const potion = session.badges < 2 ? "super-potion" : session.badges < 5 ? "hyper-potion" : "max-potion";
  addPokelockeBagItem(session, potion, 2);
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
    const pokemon = await screen.pick<PlayerPokemon | null>(question, [
      ...candidates.map(toOption),
      { label: "No, thanks", value: null },
    ]);
    if (!pokemon) {
      // It may have been a slip, and there is no second chance.
      if (await screen.pick("Are you sure? I will not be here when you come back.", LEAVE_OPTIONS)) {
        return null;
      }
      continue;
    }
    const choice = await screen.pick<{ value: T } | null>(followUp(pokemon), [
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
  await openMoves(session, pokemon, [moveId]);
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
