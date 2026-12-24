/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { initMoveAnim, loadMoveAnimAssets } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import type { MoveId } from "#enums/move-id";
import type { PlayerPokemon } from "#field/pokemon";
import { getCoopHost } from "#pokelocke/coop/coop-host";
import type { Answer } from "#pokelocke/pvp/protocol";
import { clearNewMoves, noteNewMove } from "#pokelocke/rules/move-pool";
import type { EncounterOption, EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { getTypeName } from "#pokelocke/ui/menu";

/** How often two friends are asked again if they want different things. */
const MAX_ROUNDS = 3;

interface Asked {
  text: string;
  options: readonly Answer[];
}

/** What happens if two friends never agree: a coin decides, or they go for the last option, which is the way out. */
type Stalemate = "coin" | "wayOut";

/** Whether a friend is here to have a say. */
function isFriendHere(): boolean {
  return !!globalScene.pokelocke?.coop && !!getCoopHost()?.isGuestHere;
}

export function toPicks(options: readonly Answer[]): EncounterOption<number>[] {
  return options.map((option, value) => ({ ...option, value }));
}

export function toAnswers(options: readonly EncounterOption<unknown>[]): Answer[] {
  return options.map(({ value: _, ...answer }) => answer);
}

/** Ask both players at the same time. The friend's answer is `null` if they are not there. */
export async function askBoth(
  screen: EncounterScreen,
  own: Asked,
  partners: Asked = own,
): Promise<[own: number, partners: number | null]> {
  const { speaker, spriteKeys: sprites } = screen;
  const getAnswer = getCoopHost()?.askQuestion({
    speaker,
    sprites,
    before: screen.takeSaid(),
    text: partners.text,
    options: [...partners.options],
  });
  if (own.options.some(({ description }) => description)) {
    // What the options are about takes the place of the question, so that has a page of its own.
    await screen.talk(own.text);
    screen.takeSaid();
  }
  const index = await screen.pick(own.text, toPicks(own.options));
  if (!getAnswer) {
    return [index, null];
  }
  screen.wait("Your friend is still thinking...");
  return [index, await getAnswer()];
}

/** @returns The place of the option that both want, or that they end up with if they never agree */
export async function agree(
  screen: EncounterScreen,
  text: string,
  options: readonly Answer[],
  stalemate: Stalemate = "coin",
): Promise<number> {
  let own: Asked = { text, options };
  let partners = own;
  let answers: number[] = [];
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const [mine, theirs] = await askBoth(screen, own, partners);
    if (theirs === null || mine === theirs) {
      return mine;
    }
    answers = [mine, theirs];
    const argue = (other: number) => `Your friend says "${options[other].label}". Talk it over! So, what will it be?`;
    own = { text: argue(theirs), options };
    partners = { text: argue(mine), options };
  }
  if (stalemate === "wayOut") {
    await screen.talk("You two will never agree! Let's forget about it.");
    return options.length - 1;
  }
  const settled = answers[Math.random() < 0.5 ? 0 : 1];
  await screen.talk(`You two will never agree! I flipped a coin, and it says "${options[settled].label}".`);
  return settled;
}

/** Let the player pick something, or both of them if two friends do this run together. */
export async function decide<T>(
  screen: EncounterScreen,
  message: string,
  options: readonly EncounterOption<T>[],
  stalemate: Stalemate = "coin",
): Promise<T> {
  return isFriendHere()
    ? options[await agree(screen, message, toAnswers(options), stalemate)].value
    : screen.pick(message, options);
}

/** Let the friend read what was said since the last question. Nobody waits for them to finish. */
export function tellFriend(screen: EncounterScreen): void {
  const said = isFriendHere() ? screen.takeSaid() : [];
  const text = said.pop();
  if (text) {
    const { speaker, spriteKeys: sprites } = screen;
    getCoopHost()!.askQuestion({ speaker, sprites, before: said, text, options: [{ label: "OK" }] });
  }
}

/**
 * Let whoever a Pokemon belongs to pick something.
 * @param ifAway - What happens if the friend leaves before they answer. By default, the other player picks for them
 */
export async function decideAsOwner<T>(
  screen: EncounterScreen,
  isFriends: boolean,
  message: string,
  options: readonly EncounterOption<T>[],
  ifAway: () => T | Promise<T> = () => screen.pick(message, options),
): Promise<T> {
  if (!isFriends) {
    return screen.pick(message, options);
  }
  if (!isFriendHere()) {
    return ifAway();
  }
  const { speaker, spriteKeys: sprites } = screen;
  const getAnswer = getCoopHost()!.askQuestion({
    speaker,
    sprites,
    before: screen.takeSaid(),
    text: message,
    options: toAnswers(options),
  });
  screen.wait("That is up to your friend...");
  const index = await getAnswer();
  return index === null ? ifAway() : options[index].value;
}

/** Let the friend swap in a move that their Pokemon was just taught. */
export async function letFriendMakeRoom(
  screen: EncounterScreen,
  pokemon: PlayerPokemon,
  moveId: MoveId,
): Promise<void> {
  const session = globalScene.pokelocke!;
  noteNewMove(session, pokemon.id, moveId);
  const slot = await decideAsOwner<number | null>(screen, true, `Which move makes room for ${allMoves[moveId].name}?`, [
    ...pokemon.moveset.map((move, value) => {
      const { name, type, power } = move.getMove();
      return {
        label: name,
        value,
        type,
        description: `${getTypeName(type)}, ${power > 0 ? `power ${power}` : "no damage"}.`,
      };
    }),
    { label: "Not now", value: null },
  ]);
  if (slot !== null) {
    pokemon.setMove(slot, moveId);
    void initMoveAnim(moveId).then(() => loadMoveAnimAssets([moveId], true));
    clearNewMoves(session, pokemon.id);
  }
}
