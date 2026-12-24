/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { getTypeDamageMultiplier } from "#data/type";
import { MoveCategory } from "#enums/move-category";
import type { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { getItemRarity } from "#pokelocke/content/item-odds";
import { getFinalForm } from "#pokelocke/content/species-pools";
import { EVIL_TEAMS } from "#pokelocke/content/trainer-plan";
import { decide, letFriendMakeRoom, tellFriend } from "#pokelocke/coop/deciding";
import { hasCoopRoom, isPartners, isUpToFriend } from "#pokelocke/coop/owners";
import { getJointMoney, payTogether } from "#pokelocke/coop/purse";
import { getTutorMoves } from "#pokelocke/encounters/encounter-gifts";
import { getGiftPool, joinTeam } from "#pokelocke/encounters/gift-pokemon";
import {
  addPokelockeBagItem,
  getPokelockeBagQuantity,
  removePokelockeBagItem,
  unequipPokelockeHeldItem,
} from "#pokelocke/items/bag";
import { getMissingEvolutionItems } from "#pokelocke/items/evolution-items";
import { getPokelockeItemLabel, TYPE_BOOSTER_ITEM_IDS } from "#pokelocke/items/item-catalog";
import { addTaughtMove, noteNewMove } from "#pokelocke/rules/move-pool";
import { depositPokemon, hasPartyRoom, sendAway } from "#pokelocke/run/living-box";
import { FAVOR_DELAY } from "#pokelocke/run/route-plan";
import { type EncounterKind, PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import { peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { FavorId, PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { openMoves } from "#pokelocke/town/pc-visit";
import { getHeldItemStock } from "#pokelocke/town/shop-inventory";
import { type EncounterOption, EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { describePokemon, formatPrice } from "#pokelocke/ui/format";
import { getTypeName, say } from "#pokelocke/ui/menu";
import { withScreen } from "#pokelocke/ui/scene-change";
import { PokemonData } from "#system/pokemon-data";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** How many levels ahead of its time the move is that a borrowed Pokemon comes back with. */
const LESSON_HEAD_START = 15;
/** What hatches has to have a future. */
const MIN_EGG_TOTAL = 500;
const POTION = "super-potion";
const POTIONS = 2;
const INVENTION_COST = 2000;
const INVENTION_PAYBACK = INVENTION_COST * 3;
/** No prize is rare before this many badges, and neither is a thank-you. */
const FIRST_RARE_BADGE = 2;
const FRIEND_POTIONS = 2;

const FAVORS: readonly FavorId[] = ["lend", "egg", "hurt", "inventor"];

type Returning = Extract<EncounterKind, "parent" | "inventor" | "friend">;

function receive(): void {
  globalScene.playSound("item_fanfare");
}

/** The best attack that somebody could teach a Pokemon. */
function getLesson(pokemon: PlayerPokemon): MoveId | undefined {
  return getTutorMoves(pokemon, LESSON_HEAD_START).find(moveId => allMoves[moveId].category !== MoveCategory.STATUS);
}

/** The route where somebody comes back, if there is one. */
function getReturnNode({ generatedPlan: { nodes } }: PokelockeSessionData, node: PokelockeNodePlan) {
  const routes = nodes.filter(({ kind }) => kind === PokelockeNodeKind.ROUTE);
  return routes.at(routes.indexOf(node) + FAVOR_DELAY);
}

function canAsk(session: PokelockeSessionData, node: PokelockeNodePlan, id: FavorId): boolean {
  const party = globalScene.getPlayerParty();
  const next = peekNextPokelockeBattle(session)?.node;
  switch (id) {
    case "lend":
      // Going one short should be felt on the road, not just in the gym.
      return next?.kind === PokelockeNodeKind.ROUTE && !next.townBefore && party.length > 1 && party.some(getLesson);
    case "egg":
      // Two friends would have to settle whose place it takes up.
      return !session.coop;
    case "hurt":
      return (
        getPokelockeBagQuantity(session, POTION) >= POTIONS
        && (getReturnNode(session, node)?.badges ?? 0) >= FIRST_RARE_BADGE
      );
    case "inventor":
      return getJointMoney(session) >= INVENTION_COST && !!getReturnNode(session, node);
  }
}

/** Who asks for a favor here. Nobody does while another one is still open. */
export function pickFavor(session: PokelockeSessionData, node: PokelockeNodePlan): FavorId | null {
  if (session.favor) {
    return null;
  }
  const past = session.progress.askedFavors ?? [];
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-favor`);
  return picker.pickUnique(FAVORS, FAVORS.length).find(id => !past.includes(id) && canAsk(session, node, id)) ?? null;
}

export async function askFavor(session: PokelockeSessionData, node: PokelockeNodePlan, id: FavorId): Promise<void> {
  session.progress.askedFavors ??= [];
  session.progress.askedFavors.push(id);
  const [name, sprite, ask] = {
    lend: ["Pokemon Breeder", "breeder_m", askToLend],
    egg: ["Pokemon Breeder", "breeder_f", offerEgg],
    hurt: ["Kid", "school_kid_f", askForPotions],
    inventor: ["Inventor", "worker_m", askForMoney],
  }[id] as [string, string, typeof offerEgg];
  await withScreen(
    () => EncounterScreen.open(name, sprite),
    async screen => {
      await ask(session, screen, node);
      tellFriend(screen);
    },
  );
}

function toOption(pokemon: PlayerPokemon): EncounterOption<PlayerPokemon> {
  return { label: describePokemon(pokemon), value: pokemon, species: pokemon.species.speciesId };
}

// #region Asking

async function askToLend(session: PokelockeSessionData, screen: EncounterScreen): Promise<void> {
  await screen.talk(
    "Lend me one of your Pokemon! I will teach it a strong move, and bring it back once you have beaten the next gym.",
  );
  const pokemon = await decide<PlayerPokemon | null>(
    screen,
    "Who may I borrow?",
    [
      ...globalScene
        .getPlayerParty()
        .filter(getLesson)
        .map(candidate => ({
          ...toOption(candidate),
          description: `I would teach ${candidate.getNameToRender()} a strong ${getTypeName(allMoves[getLesson(candidate)!].type)} move. You would be without it until after the gym.`,
        })),
      { label: "No, thanks", value: null },
    ],
    "wayOut",
  );
  if (!pokemon) {
    return screen.talk("I understand. It is hard to part with a friend.");
  }
  const name = pokemon.getNameToRender();
  const moveId = getLesson(pokemon)!;
  unequipPokelockeHeldItem(session, pokemon.id);
  session.favor = { id: "lend", badges: session.badges, moveId, pokemon: new PokemonData(pokemon) };
  sendAway(pokemon);
  screen.syncTeam();
  await screen.talk(`${name} is in good hands. See you after the gym!`);
}

/** Something worth the wait. It follows from the seed and from what the player owns. */
export function pickEggSpecies(session: PokelockeSessionData, node: PokelockeNodePlan): SpeciesId {
  const pool = getGiftPool(session.caughtFamilies).filter(
    speciesId => getFinalForm(speciesId).speciesId !== speciesId && getFinalForm(speciesId).baseTotal >= MIN_EGG_TOTAL,
  );
  return new SeededPicker(`${session.runSeed}-${node.id}-egg`).pick(pool);
}

async function offerEgg(
  session: PokelockeSessionData,
  screen: EncounterScreen,
  node: PokelockeNodePlan,
): Promise<void> {
  const speciesId = pickEggSpecies(session, node);
  const party = globalScene.getPlayerParty();
  await screen.talk(
    `I found this egg. It should be a ${getTypeName(getPokemonSpecies(speciesId).type1)} type, and strong once it grows up!`,
  );
  const isTaken = await screen.pick(
    "It has to stay in your party until it hatches, after the next gym. That leaves room for five others. Will you take it?",
    [
      { label: "Take the egg", value: true },
      { label: "No, thanks", value: false },
    ],
  );
  const isFull = isTaken && !hasPartyRoom(session);
  const outgoing = isFull
    ? await screen.pick<PlayerPokemon | null>("Your party is full. Who goes to the box to make room?", [
        ...party.map(toOption),
        { label: "Nobody, so no egg for me", value: null },
      ])
    : null;
  if (!isTaken || (isFull && !outgoing)) {
    return screen.talk("Then I will look after it myself.");
  }
  if (outgoing) {
    unequipPokelockeHeldItem(session, outgoing.id);
    depositPokemon(session, outgoing);
  }
  session.favor = { id: "egg", badges: session.badges, speciesId };
  receive();
  screen.syncTeam();
  await screen.talk("You received the egg! Keep it warm.");
}

async function askForPotions(
  session: PokelockeSessionData,
  screen: EncounterScreen,
  node: PokelockeNodePlan,
): Promise<void> {
  const label = getPokelockeItemLabel(POTION);
  const isGiven = await decide(
    screen,
    `My Pokemon is hurt! Please, do you have ${POTIONS} ${label}s? My parents will thank you with something rare!`,
    [
      { label: `Give ${POTIONS} of ${getPokelockeBagQuantity(session, POTION)}`, value: true },
      { label: "No, sorry", value: false },
    ],
    "wayOut",
  );
  if (!isGiven || !removePokelockeBagItem(session, POTION, POTIONS).success) {
    return screen.talk("Oh... I will keep asking, then.");
  }
  session.favor = { id: "hurt", badges: session.badges };
  getReturnNode(session, node)!.encounter = "parent";
  await screen.talk("Thank you! It is feeling better already! I will tell my parents about you!");
}

async function askForMoney(
  session: PokelockeSessionData,
  screen: EncounterScreen,
  node: PokelockeNodePlan,
): Promise<void> {
  const isGiven = await decide(
    screen,
    `I am ${formatPrice(INVENTION_COST)} short of finishing my evolution machine! You would get an evolution item that you can use, or three times the money.`,
    [
      { label: `Pay ${formatPrice(INVENTION_COST)}`, value: true, detail: `of ${formatPrice(getJointMoney(session))}` },
      { label: "No, thanks", value: false },
    ],
    "wayOut",
  );
  if (!isGiven) {
    return screen.talk("Your loss! You will read about me one day!");
  }
  payTogether(session, INVENTION_COST);
  session.favor = { id: "inventor", badges: session.badges };
  getReturnNode(session, node)!.encounter = "inventor";
  await screen.talk("You will not regret this! I will find you on the road!");
}

// #endregion
// #region Coming back

export function isReturning(encounter: EncounterKind | undefined): encounter is Returning {
  return encounter === "parent" || encounter === "inventor" || encounter === "friend";
}

/** Somebody comes back to return a favor. */
export async function meetReturning(session: PokelockeSessionData, encounter: Returning): Promise<void> {
  const [name, sprite, thank] = {
    parent: ["Kid's Parent", "beauty", thankForPotions],
    inventor: ["Inventor", "worker_m", thankForMoney],
    friend: ["Traveler", "backpacker_f", thankForRescue],
  }[encounter] as [string, string, (session: PokelockeSessionData) => string];
  const message = thank(session);
  await withScreen(
    () => EncounterScreen.open(name, sprite),
    async screen => {
      receive();
      await screen.talk(message);
      tellFriend(screen);
    },
  );
}

function isOwned({ bag, heldItemSlots }: PokelockeSessionData, itemId: string): boolean {
  return [...bag, ...heldItemSlots].some(entry => entry.itemId === itemId);
}

function thankForPotions(session: PokelockeSessionData): string {
  session.favor = undefined;
  const itemId = pickRareItem(session);
  addPokelockeBagItem(session, itemId, 1);
  return `You are the one who helped my child! Please, take this ${getPokelockeItemLabel(itemId)}. We are so grateful!`;
}

/** A rare held item that the player does not have, or else any of them. */
export function pickRareItem(session: PokelockeSessionData): string {
  const rare = getHeldItemStock(true).filter(itemId => getItemRarity(itemId) === "rare");
  const fresh = rare.filter(itemId => !isOwned(session, itemId));
  return new SeededPicker(`${session.runSeed}-thanks`).pick(fresh.length > 0 ? fresh : rare);
}

function thankForMoney(session: PokelockeSessionData): string {
  session.favor = undefined;
  const items = getMissingEvolutionItems(session);
  if (items.length === 0) {
    globalScene.addMoney(INVENTION_PAYBACK);
    return `It sold! Nobody on your team needs an evolution item, so here is your share: ${formatPrice(INVENTION_PAYBACK)}!`;
  }
  const itemId = new SeededPicker(`${session.runSeed}-invention`).pick(items);
  addPokelockeBagItem(session, itemId, 1);
  return `My machine works! And look what it made: the ${getPokelockeItemLabel(itemId)}! It is yours, as promised!`;
}

/** Something that makes the attacks stronger that hurt the evil team the most. */
export function pickItemAgainst(session: PokelockeSessionData, types: readonly number[]): string {
  const attacks = globalScene
    .getPlayerParty()
    .flatMap(pokemon => pokemon.moveset.map(move => move.getMove()))
    .filter(({ power }) => power > 0)
    .map(({ type }) => ({
      // The boosters are listed in the order of the type enum.
      itemId: TYPE_BOOSTER_ITEM_IDS[type],
      targets: types.filter(target => getTypeDamageMultiplier(type, target) > 1).length,
    }))
    .filter(({ itemId, targets }) => itemId && targets > 0 && !isOwned(session, itemId))
    .sort((a, b) => b.targets - a.targets);
  return attacks.at(0)?.itemId ?? "expert-belt";
}

function thankForRescue(session: PokelockeSessionData): string {
  const { evilTeamName } = session.generatedPlan;
  const { types } = EVIL_TEAMS.find(({ name }) => name === evilTeamName)!;
  const itemId = pickItemAgainst(session, types);
  addPokelockeBagItem(session, itemId, 1);
  addPokelockeBagItem(session, "hyper-potion", FRIEND_POTIONS);
  return `You saved me from that grunt! ${evilTeamName}'s hideout is full of ${types.map(getTypeName).join(", ")} types, so take this ${getPokelockeItemLabel(itemId)} and ${FRIEND_POTIONS} Hyper Potions!`;
}

/** In the town after the gym, a borrowed Pokemon comes back and an egg hatches. */
export async function settleFavor(session: PokelockeSessionData): Promise<void> {
  const { favor } = session;
  if (!favor || session.badges <= favor.badges) {
    return;
  }
  if (favor.id === "lend") {
    session.favor = undefined;
    await bringBack(session, favor.pokemon!, favor.moveId!);
  } else if (favor.id === "egg") {
    // The egg makes room for what is in it.
    session.favor = undefined;
    const { name, isInBox } = await joinTeam(session, favor.speciesId!);
    receive();
    await say(`Oh? The egg is moving...$${name} hatched from the egg!${isInBox ? " It is waiting in the box." : ""}`);
  }
}

async function bringBack(session: PokelockeSessionData, data: PokemonData, moveId: MoveId): Promise<void> {
  // Entries are plain objects after a reload, so they need to be wrapped again.
  const pokemon = new PokemonData(data).toPokemon() as PlayerPokemon;
  pokemon.setVisible(false);
  addTaughtMove(pokemon, moveId);
  noteNewMove(session, pokemon.id, moveId);
  const name = pokemon.getNameToRender();
  const isInBox = session.coop ? !hasCoopRoom(session, isPartners(pokemon, session)) : !hasPartyRoom(session);
  if (isInBox) {
    session.livingBox.push(new PokemonData(pokemon));
    pokemon.destroy();
  } else {
    await pokemon.loadAssets(false);
    globalScene.getPlayerParty().push(pokemon);
  }
  await withScreen(
    () => EncounterScreen.open("Pokemon Breeder", "breeder_m"),
    async screen => {
      receive();
      await screen.talk(
        `Here is ${name}, as promised! It has learned ${allMoves[moveId].name}.${isInBox ? " Your party is full, so it is in the box." : ""}`,
      );
      if (isUpToFriend(pokemon)) {
        await letFriendMakeRoom(screen, pokemon, moveId);
      } else if (!isInBox) {
        await openMoves(session, pokemon, [moveId]);
      }
    },
  );
}

// #endregion
