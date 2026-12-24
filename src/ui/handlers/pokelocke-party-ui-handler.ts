/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { Button } from "#enums/buttons";
import { Command } from "#enums/command";
import type { PlayerPokemon } from "#field/pokemon";
import type { CommandPhase } from "#phases/command-phase";
import { getReplacements, isCoop, isPartners } from "#pokelocke/coop/owners";
import { TeamScreen } from "#pokelocke/ui/team-screen";
import { PartyOption, PartyUiHandler, PartyUiMode } from "#ui/party-ui-handler";
import type { Hotspot } from "#ui/utils/hotspots";

const SWITCH_MODES: readonly PartyUiMode[] = [
  PartyUiMode.SWITCH,
  PartyUiMode.FAINT_SWITCH,
  PartyUiMode.POST_BATTLE_SWITCH,
];

/** The party menu, with {@linkcode TeamScreen} standing in for it when a Pokemon is switched in during a run. */
export class PokelockePartyUiHandler extends PartyUiHandler {
  private screen: TeamScreen | null = null;

  public override show(args: any[]): boolean {
    if (!super.show(args)) {
      return false;
    }
    if (globalScene.gameMode.isNuzlockeRoguelite && SWITCH_MODES.includes(this.partyUiMode)) {
      this.openScreen();
    }
    return true;
  }

  private openScreen(): void {
    const party = globalScene.getPlayerParty();
    const battlerCount = globalScene.currentBattle.getBattlerCount();
    const firstChoice = party.findIndex((pokemon, index) => index >= battlerCount && !pokemon.isFainted());
    const isTrapped = this.partyUiMode === PartyUiMode.SWITCH && party[this.fieldIndex].isTrapped();
    // In a double battle, the first Pokemon may already have called for a replacement.
    const partnerCommand =
      this.partyUiMode === PartyUiMode.SWITCH && this.fieldIndex > 0
        ? globalScene.currentBattle.turnCommands[this.fieldIndex - 1]
        : null;
    const takenIndex = partnerCommand?.command === Command.POKEMON ? partnerCommand.cursor : undefined;
    const replacements = isCoop() ? getReplacements(this.fieldIndex) : [];
    this.screen = new TeamScreen({
      title: this.partyUiMode === PartyUiMode.FAINT_SWITCH ? "Who goes next?" : "Choose a Pokémon.",
      team: party,
      index: Math.max(firstChoice, 0),
      leadCount: Math.min(battlerCount, party.length),
      action: "Send out",
      canLeave: this.allowCancel(),
      ...(isCoop() ? { getTag: (pokemon: PlayerPokemon) => (isPartners(pokemon) ? "Friend's" : "") } : {}),
      getObstacle: (pokemon, index) => {
        if (pokemon.isFainted()) {
          return `${pokemon.getNameToRender()} has no energy left!`;
        }
        if (index < battlerCount) {
          return `${pokemon.getNameToRender()} is already in battle!`;
        }
        if (isCoop() && !replacements.includes(pokemon)) {
          return `${pokemon.getNameToRender()} listens to ${isPartners(pokemon) ? "your friend" : "you"}!`;
        }
        if (index === takenIndex) {
          return `${pokemon.getNameToRender()} is already on its way in!`;
        }
        return isTrapped ? `${party[this.fieldIndex].getNameToRender()} can't be switched out!` : null;
      },
    });
    this.screen.browse(choice => {
      if (choice === null) {
        this.processPartyCancelInput();
      } else {
        this.sendOut(choice);
      }
    });
  }

  private sendOut(index: number): void {
    const { selectCallback } = this;
    if (selectCallback) {
      this.selectCallback = null;
      selectCallback(index, this.isBatonPassMove() ? PartyOption.PASS_BATON : PartyOption.SEND_OUT);
    } else {
      (globalScene.phaseManager.getCurrentPhase() as CommandPhase).handleCommand(Command.POKEMON, index, false);
    }
  }

  public override setCursor(cursor: number): boolean {
    return this.screen ? this.screen.moveTo(cursor) : super.setCursor(cursor);
  }

  public override processInput(button: Button): boolean {
    if (!this.screen) {
      return super.processInput(button);
    }
    const success = this.screen.processInput(button);
    if (success) {
      this.getUi().playSelect();
    }
    return success;
  }

  public override getHotspots(): Hotspot[] {
    if (!this.screen) {
      return super.getHotspots();
    }
    return this.screen.isWaiting ? this.screen.getHotspots() : [];
  }

  public override clear(): void {
    super.clear();
    this.screen?.close();
    this.screen = null;
  }
}
