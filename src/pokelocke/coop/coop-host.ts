/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allMoves } from "#data/data-lists";
import { getPokeballName } from "#data/pokeball";
import { Command } from "#enums/command";
import type { SpeciesId } from "#enums/species-id";
import { isPartners } from "#pokelocke/coop/owners";
import { commandPartnerTurn, createPartnerTurnAsk } from "#pokelocke/coop/partner-options";
import { createCoopView } from "#pokelocke/pvp/battle-view";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { isInPokelockeBattle, PvpHost } from "#pokelocke/pvp/host";
import type { BattleView, BossChoice, HostMessage, LootView, Menu, Question, RoomMode } from "#pokelocke/pvp/protocol";
import type { PickedStarter } from "#pokelocke/ui/starter-screen";

/** The browser that runs a game for two. The friend fights on the same side, with their own Pokemon. */
export class CoopHost extends PvpHost {
  public override readonly mode: RoomMode = "coop";
  protected override readonly giveUpLabel = "Play for them";

  /** The computer plays every opponent. */
  public override get isPlaying(): boolean {
    return false;
  }

  protected override isBattleShown(): boolean {
    return isInPokelockeBattle();
  }

  protected override createView(): BattleView {
    return createCoopView(describeOwnPlan());
  }

  protected override describeScene(): string {
    const phase = globalScene.phaseManager.getCurrentPhase()?.phaseName;
    if (!globalScene.pokelocke || phase === "TitlePhase") {
      return "Your friend is about to start.";
    }
    return phase === "PokelockeTownPhase" ? "You are both in town." : "On the way to the next battle.";
  }

  /** Both players are on the same side, so messages are right as they are. */
  protected override translate(text: string): string {
    return text;
  }

  protected override tickJobs(): void {}

  public override async finishWork(): Promise<void> {}

  protected override openTurnAsks(): void {
    if (!this.isComputerPlaying) {
      globalScene.getPlayerField().forEach((pokemon, slot) => {
        if (pokemon.isActive(true) && isPartners(pokemon)) {
          this.askForTurn(slot, id => createPartnerTurnAsk(id, slot));
        }
      });
    }
  }

  /**
   * Let the friend choose their first Pokemon from everything that they have unlocked themselves.
   * @param taken - The first Pokemon of the other player
   * @returns Their choice, or `null` if they are not there
   */
  public async pickStarter(taken: SpeciesId): Promise<PickedStarter | null> {
    const choice = await this.askNow(id => ({ id, slot: 1, moves: [], switches: [], starter: { taken } }));
    if (choice?.kind !== "starter") {
      return null;
    }
    const { speciesId, abilityIndex, isShiny = false } = choice;
    return { speciesId, abilityIndex, isShiny };
  }

  /**
   * Ask the friend something while this player thinks about it as well.
   * @returns Waits for their answer, which is `null` if they are not there
   */
  public askQuestion(question: Question): () => Promise<number | null> {
    const entry = this.isComputerPlaying ? null : this.open(id => ({ id, slot: 1, moves: [], switches: [], question }));
    return async () => {
      const choice = entry && (await this.waitFor(entry));
      return choice?.kind === "answer" ? choice.index : null;
    };
  }

  /**
   * Let the friend pick from a menu, while this player does something else.
   * @returns Their choice, which is `null` if it was called off, and a way to do that
   */
  public openMenu(menu: Menu): { choice: Promise<BossChoice | null>; cancel: () => void } {
    const entry = this.open(id => ({ id, slot: 1, moves: [], switches: [], menu }))!;
    return { choice: entry.choice, cancel: () => this.settle(entry, null) };
  }

  /** Show the friend what there is to share. Works like {@linkcode openMenu}. */
  public openLoot(loot: LootView): { choice: Promise<BossChoice | null>; cancel: () => void } {
    const entry = this.open(id => ({ id, slot: 1, moves: [], switches: [], loot }))!;
    return { choice: entry.choice, cancel: () => this.settle(entry, null) };
  }

  /** @returns Whether the friend has given this Pokemon something to do */
  public async commandPartner(slot: number): Promise<boolean> {
    const choice = await this.getTurnChoice(slot);
    return choice !== null && commandPartnerTurn(slot, choice);
  }

  /** @returns The party position of whoever the friend sends out, or -1 if they are not there to decide */
  public async pickReplacement(slot: number, pokemonIds: number[]): Promise<number> {
    const { isComputerPlaying } = this;
    const choice = isComputerPlaying
      ? null
      : await this.askNow(
          id => ({ id, slot, moves: [], switches: pokemonIds }) satisfies Extract<HostMessage, { t: "ask" }>["ask"],
        );
    return choice?.kind === "switch" ? globalScene.getPlayerParty().findIndex(({ id }) => id === choice.pokemonId) : -1;
  }
}

/** What the player at this computer has told their Pokemon to do, for the friend to work with. */
function describeOwnPlan(): string {
  const { turnCommands } = globalScene.currentBattle;
  const party = globalScene.getPlayerParty();
  const plans = globalScene.getPlayerField().flatMap((pokemon, slot) => {
    const command = turnCommands[slot];
    if (!command || isPartners(pokemon)) {
      return [];
    }
    const name = pokemon.getNameToRender();
    if (command.command === Command.POKEMON) {
      return [`${name} makes room for ${party[command.cursor!]?.getNameToRender()}`];
    }
    if (command.command === Command.BALL) {
      return [`${name}: ${getPokeballName(command.cursor!)}`];
    }
    if (!command.move) {
      return [];
    }
    const { move, targets } = command.move;
    const [target] = command.targets ?? targets;
    const victim = globalScene.getField()[target];
    const isAimed = victim && victim !== pokemon && (command.targets ?? targets).length === 1;
    return [`${name}: ${allMoves[move].name}${isAimed ? ` on ${victim.getNameToRender()}` : ""}`];
  });
  return plans.join(", ");
}

/** The room for a run that two friends do together, if there is one. */
export function getCoopHost(): CoopHost | null {
  const host = getPvpHost();
  return host instanceof CoopHost ? host : null;
}
