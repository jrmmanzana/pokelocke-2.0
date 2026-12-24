/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { AbilityId } from "#enums/ability-id";
import { BattleType } from "#enums/battle-type";
import { BattlerIndex } from "#enums/battler-index";
import { BattlerTagType } from "#enums/battler-tag-type";
import { Command } from "#enums/command";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokeballType } from "#enums/pokeball";
import { getReplacements, isPartnersThrow } from "#pokelocke/coop/owners";
import { asPartner } from "#pokelocke/items/bag";
import { getPokelockePokeballQuantity } from "#pokelocke/items/pokeball-bag";
import { getTargetOptions } from "#pokelocke/pvp/boss-options";
import type { BallOption, BossAsk, BossChoice, MoveOption } from "#pokelocke/pvp/protocol";
import { canThrowBallOnCurrentPokelockeRoute } from "#pokelocke/run/route-catch-ledger";

const BALLS = [
  PokeballType.POKEBALL,
  PokeballType.GREAT_BALL,
  PokeballType.ULTRA_BALL,
  PokeballType.ROGUE_BALL,
  PokeballType.MASTER_BALL,
];

/** @returns What the friend's Pokemon in this place can do this turn, or `null` if there is nothing to decide */
export function createPartnerTurnAsk(id: string, slot: number): BossAsk | null {
  const pokemon = globalScene.getPlayerField()[slot];
  const isInsideAlly = pokemon.hasAbility(AbilityId.COMMANDER) && !!pokemon.getAlly()?.getTag(BattlerTagType.COMMANDED);
  if (pokemon.getMoveQueue().length > 0 || isInsideAlly) {
    return null;
  }
  let moves: MoveOption[] = pokemon.getMoveset().map((move, index) => {
    const [isUsable, problem] = pokemon.trySelectMove(index);
    return {
      index,
      problem: isUsable ? "" : problem || "Not possible now",
      targets: getTargetOptions(pokemon, move.moveId),
    };
  });
  if (moves.every(({ problem }) => problem)) {
    moves = [{ index: -1, problem: "", targets: getTargetOptions(pokemon, MoveId.STRUGGLE) }];
  }
  const switches = pokemon.isTrapped() ? [] : getReplacements(slot).map(({ id: pokemonId }) => pokemonId);
  return { id, slot, moves, switches, balls: getBallOptions(slot) };
}

/** Everybody throws at their own encounter, across from them, and at the other one once theirs is gone. */
export function getBallTarget(slot: number): BattlerIndex {
  const field = globalScene.getEnemyField();
  const index = field[slot]?.isActive(true)
    ? slot
    : Math.max(
        field.findIndex(pokemon => pokemon.isActive(true)),
        0,
      );
  return BattlerIndex.ENEMY + index;
}

function getBallOptions(slot: number): BallOption[] {
  const { currentBattle, pokelocke } = globalScene;
  if (
    currentBattle.battleType !== BattleType.WILD
    || !canThrowBallOnCurrentPokelockeRoute(pokelocke, isPartnersThrow(slot))
  ) {
    return [];
  }
  const partners = pokelocke && asPartner(pokelocke);
  return BALLS.map(ball => ({ ball, count: getPokelockePokeballQuantity(partners, ball) })).filter(
    ({ count }) => count > 0,
  );
}

/** Do in the coming turn what the friend chose. */
export function commandPartnerTurn(slot: number, choice: BossChoice): boolean {
  const { currentBattle } = globalScene;
  const party = globalScene.getPlayerParty();
  if (choice.kind === "switch") {
    const cursor = party.findIndex(({ id }) => id === choice.pokemonId);
    const isTaken = Object.entries(currentBattle.turnCommands).some(
      ([index, command]) =>
        +index < slot && command?.command === Command.POKEMON && command.cursor === cursor && !command.skip,
    );
    if (cursor === -1 || isTaken) {
      return false;
    }
    currentBattle.turnCommands[slot] = { command: Command.POKEMON, cursor, args: [false] };
    return true;
  }
  if (choice.kind === "ball") {
    if (!getBallOptions(slot).some(({ ball }) => ball === choice.ball)) {
      return false;
    }
    currentBattle.turnCommands[slot] = {
      command: Command.BALL,
      cursor: choice.ball,
      targets: [getBallTarget(slot)],
    };
    return true;
  }
  if (choice.kind !== "move") {
    return false;
  }
  const { targets } = choice;
  const move = choice.index === -1 ? MoveId.STRUGGLE : party[slot].getMoveset()[choice.index].moveId;
  const useMode = MoveUseMode.NORMAL;
  currentBattle.preTurnCommands[slot] = { command: Command.FIGHT, targets: [slot], skip: true };
  currentBattle.turnCommands[slot] = {
    command: Command.FIGHT,
    cursor: choice.index,
    move: { move, targets, useMode },
    targets,
    args: [useMode, undefined],
  };
  return true;
}
