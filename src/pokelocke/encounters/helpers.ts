/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities } from "#data/data-lists";
import type { SpeciesId } from "#enums/species-id";
import { askBoth, tellFriend, toAnswers } from "#pokelocke/coop/deciding";
import { findFirstPokemon, getImpression } from "#pokelocke/encounters/first-pokemon";
import {
  draftGiftPokemon,
  evolveTo,
  getTeamLevel,
  joinTeam,
  pickGiftPokemon,
  rateStrength,
} from "#pokelocke/encounters/gift-pokemon";
import { CONDOLENCES, GOOD_PICKS, OFFERS, PROFESSOR_NAME, pickLine, SECOND_LOOKS } from "#pokelocke/encounters/lines";
import { countLiving } from "#pokelocke/run/living-box";
import { PokelockeNodeKind, type PokelockeNodePlan, type PokelockeStepPlan } from "#pokelocke/run/run-node";
import { getNextChallenge, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { getTypeName } from "#pokelocke/ui/menu";
import { PROFESSOR_SPRITE } from "#pokelocke/ui/professor-picture";
import { withScreen } from "#pokelocke/ui/scene-change";
import { trainerConfigs } from "#trainers/trainer-config";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** With this many living Pokemon or fewer, the player gets one more. */
const FEW_POKEMON = 3;
/** From here on, a Pokemon out of the professor's three is a good one. See {@linkcode rateStrength}. */
const GOOD_STRENGTH = 1;

/**
 * Let the player pick one of three Pokemon.
 * @param isEvolved - Whether they come from somebody who trains them. One of those is good against the next gym.
 *   Otherwise they are a draft that depends on how strong the first Pokemon of the player is.
 */
export async function offerPokemon(
  session: PokelockeSessionData,
  screen: EncounterScreen,
  message: string,
  isEvolved: boolean,
): Promise<void> {
  await screen.talk(message);
  const gym = getNextChallenge(session)!;
  const level = getTeamLevel();
  // What is on offer depends on the first Pokemon of whoever gets to pick.
  const createOptions = (key: string, owned: readonly SpeciesId[], starter: SpeciesId) => {
    const picker = new SeededPicker(`${session.runSeed}-${gym.id}-${key}`);
    const candidates = isEvolved
      ? pickGiftPokemon(picker, owned, gym.type!, gym.levelCap, speciesId => evolveTo(speciesId, level))
      : draftGiftPokemon(picker, owned, starter, gym.levelCap);
    return candidates.map(toOption);
  };
  // The first Pokemon of both are recorded before any catch, the player's before the friend's.
  const [starter, friendsStarter] = session.caughtFamilies;
  const options = createOptions("gift", session.caughtFamilies, starter);
  const question = "Which one would you like?";
  // Only the professor remembers what became of it, and makes fun of whoever picks a good one.
  const noteGift = async (speciesId: SpeciesId) => {
    if (isEvolved) {
      return;
    }
    session.progress.professorGift = speciesId;
    if (rateStrength(speciesId) >= GOOD_STRENGTH) {
      await screen.talk(pickLine("good-pick", GOOD_PICKS, { G: getPokemonSpecies(speciesId).getName() }));
    }
  };
  if (session.coop) {
    // There is one for each of them, out of three others.
    const taken = options.map(({ value }) => getPokemonSpecies(value).getRootSpeciesId(true));
    const others = createOptions("friends-gift", [...session.caughtFamilies, ...taken], friendsStarter);
    const [own, partners] = await askBoth(
      screen,
      { text: question, options: toAnswers(options) },
      { text: question, options: toAnswers(others) },
    );
    const forFriend = partners === null ? await screen.pick("And for your friend?", others) : others[partners].value;
    await noteGift(options[own].value);
    const mine = await joinTeam(session, options[own].value, level);
    const theirs = await joinTeam(session, forFriend, level, true);
    screen.syncTeam();
    globalScene.playSound("item_fanfare");
    await screen.talk(`You received ${mine.name}, and your friend received ${theirs.name}!`);
    tellFriend(screen);
    return;
  }
  const speciesId = await screen.pick(question, options);
  await noteGift(speciesId);
  const { name, isInBox } = await joinTeam(session, speciesId, level);
  screen.syncTeam();
  globalScene.playSound("item_fanfare");
  await screen.talk(`You received ${name}!${isInBox ? " Your party is full, so it is waiting in the box." : ""}`);
}

function toOption(candidate: SpeciesId) {
  const species = getPokemonSpecies(candidate);
  const { name, description } = allAbilities[species.ability1];
  const types = [species.type1, species.type2].filter(type => type !== null).map(getTypeName);
  return {
    label: species.getName(),
    value: candidate,
    species: candidate,
    description: `${types.join("/")} type, with ${name}: ${description}`,
  };
}

/** The professor catches up before gym 1. */
export async function meetProfessor(session: PokelockeSessionData): Promise<void> {
  const { speciesId, name, where } = findFirstPokemon(session);
  const comments = {
    party: SECOND_LOOKS[getImpression(speciesId)],
    away: SECOND_LOOKS[getImpression(speciesId)],
    dead: CONDOLENCES,
    gone: SECOND_LOOKS.ordinary,
  }[where];
  const comment = pickLine("second-look", comments, where === "gone" ? {} : { S: name });
  const offer = pickLine("offer", OFFERS, { T: getTypeName(getNextChallenge(session)!.type!) });
  await withScreen(
    () => EncounterScreen.open(PROFESSOR_NAME, PROFESSOR_SPRITE),
    async screen => {
      await screen.talk(comment);
      await offerPokemon(session, screen, offer, false);
    },
  );
}

/** Whether somebody should help out a player who is about to face a gym with hardly any Pokemon. Once per run. */
export function needsBreeder(session: PokelockeSessionData): boolean {
  return (
    !session.progress.metBreeder
    && session.badges > 0
    && peekNextPokelockeBattle(session)?.node.kind === PokelockeNodeKind.GYM
    && countLiving(session) <= FEW_POKEMON
  );
}

export async function meetBreeder(session: PokelockeSessionData): Promise<void> {
  session.progress.metBreeder = true;
  await withScreen(
    () => EncounterScreen.open("Pokemon Breeder", "breeder_f"),
    screen =>
      offerPokemon(
        session,
        screen,
        "Is that all you have left? You cannot face a gym like this. Take one of mine!",
        true,
      ),
  );
}

/** A champion looks after the party in the hideout of the evil team. */
export async function meetHealer(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  step: PokelockeStepPlan,
): Promise<void> {
  const config = trainerConfigs[step.healer!];
  const isOver = step === node.steps.at(-1);
  const { evilTeamName } = session.generatedPlan;
  await withScreen(
    () => EncounterScreen.open(config.name, config.getSpriteKey()),
    async screen => {
      await screen.talk(
        isOver
          ? `You did it! ${evilTeamName} kept a legendary Pokemon in the chamber behind here. Rest up, then go and see!`
          : `I am ${config.name}. I came to stop ${evilTeamName}, but you beat me to it! Let me patch up your team.`,
      );
      await screen.healTeam();
      tellFriend(screen);
    },
  );
}
