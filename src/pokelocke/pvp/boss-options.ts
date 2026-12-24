/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { speciesStarterCosts } from "#balance/starters";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import type { Pokemon } from "#field/pokemon";
import { getMoveTargets } from "#moves/move-utils";
import type { BossAsk, BossChoice, MoveOption } from "#pokelocke/pvp/protocol";

export function getTargetOptions(user: Pokemon, moveId: MoveId): BattlerIndex[][] {
  const { targets, multiple } = getMoveTargets(user, moveId);
  return multiple || targets.length <= 1 ? [targets] : targets.map(target => [target]);
}

/** Who could come in for the Pokemon in this position. With two trainers, each only sends out their own. */
export function getSwitchOptions(slot: number): number[] {
  const party = globalScene.getEnemyParty();
  const hasPartner = globalScene.currentBattle.trainer?.isPartner();
  return party
    .filter(
      pokemon =>
        pokemon.isAllowedInBattle()
        && !pokemon.isOnField()
        && (!hasPartner || pokemon.trainerSlot === party[slot]?.trainerSlot),
    )
    .map(({ id }) => id);
}

/** @returns What the Pokemon in this position can do this turn, or `null` if there is nothing to decide */
export function createTurnAsk(id: string, slot: number): BossAsk | null {
  const pokemon = globalScene.getEnemyField()[slot];
  const isInsideAlly = pokemon.hasAbility(AbilityId.COMMANDER) && !!pokemon.getAlly()?.getTag(BattlerTagType.COMMANDED);
  // It may also be in the middle of a move, or has to rest after one.
  if (pokemon.getMoveQueue().length > 0 || isInsideAlly) {
    return null;
  }
  let moves: MoveOption[] = pokemon.getMoveset().map((move, index) => {
    const [isUsable, problem] = move.isUsable(pokemon, false, true);
    return {
      index,
      problem: isUsable ? "" : problem || "Not possible now",
      targets: getTargetOptions(pokemon, move.moveId),
    };
  });
  if (moves.every(({ problem }) => problem)) {
    moves = [{ index: -1, problem: "", targets: getTargetOptions(pokemon, MoveId.STRUGGLE) }];
  }
  return { id, slot, moves, switches: pokemon.isTrapped() ? [] : getSwitchOptions(slot) };
}

export function createSwitchAsk(id: string, slot: number): BossAsk | null {
  const switches = getSwitchOptions(slot);
  // With only one left, there is nothing to pick.
  return switches.length > 1 ? { id, slot, moves: [], switches } : null;
}

/** Messages come from another computer, so never trust that a choice is one of those on offer. */
export function isLegalChoice(
  { moves, switches, balls, starter, question, menu, loot }: BossAsk,
  choice: BossChoice,
): boolean {
  switch (choice.kind) {
    case "switch":
      return switches.includes(choice.pokemonId);
    case "answer":
      return question?.options[choice.index] !== undefined;
    case "entry":
      if (loot) {
        return choice.index === null || !!loot.items[choice.index];
      }
      return choice.index === null ? menu?.isRoot === false : !!menu?.tabs[choice.tab]?.entries[choice.index];
    case "ball":
      return !!balls?.some(({ ball }) => ball === choice.ball);
    case "starter":
      return (
        !!starter
        && choice.speciesId !== starter.taken
        && Object.hasOwn(speciesStarterCosts, choice.speciesId)
        && [0, 1, 2].includes(choice.abilityIndex)
        && [true, false, undefined].includes(choice.isShiny)
      );
  }
  const option = moves.find(({ index }) => index === choice.index);
  return !!option && !option.problem && option.targets.some(targets => `${targets}` === `${choice.targets}`);
}

/** Do in the coming turn what the boss player chose. */
export function commandTurn(slot: number, choice: BossChoice): boolean {
  const { currentBattle } = globalScene;
  const pokemon = globalScene.getEnemyField()[slot];
  const battlerIndex = slot + BattlerIndex.ENEMY;
  if (choice.kind === "switch") {
    const cursor = globalScene.getEnemyParty().findIndex(({ id }) => id === choice.pokemonId);
    // Its partner may already have sent out the same Pokemon.
    const isTaken = Object.entries(currentBattle.turnCommands).some(
      ([index, command]) =>
        +index >= BattlerIndex.ENEMY
        && +index < battlerIndex
        && command?.command === Command.POKEMON
        && command.cursor === cursor,
    );
    if (cursor === -1 || isTaken) {
      return false;
    }
    currentBattle.turnCommands[battlerIndex] = { command: Command.POKEMON, cursor, args: [false] };
    return true;
  }
  if (choice.kind !== "move") {
    return false;
  }
  if (currentBattle.trainer?.shouldTera(pokemon)) {
    currentBattle.preTurnCommands[battlerIndex] = { command: Command.TERA };
  }
  const move = choice.index === -1 ? MoveId.STRUGGLE : pokemon.getMoveset()[choice.index].moveId;
  currentBattle.turnCommands[battlerIndex] = {
    command: Command.FIGHT,
    move: { move, targets: choice.targets, useMode: MoveUseMode.NORMAL },
  };
  return true;
}
