import { globalScene } from "#app/global-scene";
import { ExpGainsSpeed } from "#enums/exp-gains-speed";
import { ExpNotification } from "#enums/exp-notification";
import { ExpBoosterModifier } from "#modifiers/modifier";
import { PlayerPartyMemberPokemonPhase } from "#phases/player-party-member-pokemon-phase";
import { NumberHolder } from "#utils/common";

export class ShowPartyExpBarPhase extends PlayerPartyMemberPokemonPhase {
  public readonly phaseName = "ShowPartyExpBarPhase";
  private expValue: number;

  constructor(partyMemberIndex: number, expValue: number) {
    super(partyMemberIndex);

    this.expValue = expValue;
  }

  start() {
    super.start();

    // In a Nuzlocke the whole team gains experience all the time, so only new levels are worth a mention.
    const notification =
      globalScene.gameMode.isNuzlockeRoguelite && globalScene.expParty === ExpNotification.DEFAULT
        ? ExpNotification.ONLY_LEVEL_UP
        : globalScene.expParty;
    const pokemon = this.getPokemon();
    const exp = new NumberHolder(this.expValue);
    globalScene.applyModifiers(ExpBoosterModifier, true, exp);
    exp.value = Math.floor(exp.value);

    const lastLevel = pokemon.level;
    pokemon.addExp(exp.value);
    const newLevel = pokemon.level;
    if (newLevel > lastLevel) {
      globalScene.phaseManager.unshiftNew("LevelUpPhase", this.partyMemberIndex, lastLevel, newLevel);
    }
    globalScene.phaseManager.unshiftNew("HidePartyExpBarPhase");
    pokemon.updateInfo();

    if (notification === ExpNotification.SKIP) {
      this.end();
    } else if (notification === ExpNotification.ONLY_LEVEL_UP) {
      if (newLevel > lastLevel) {
        // this means if we level up
        // instead of displaying the exp gain in the small frame, we display the new level
        // we use the same method for mode 0 & 1, by giving a parameter saying to display the exp or the level
        globalScene.partyExpBar
          .showPokemonExp(pokemon, exp.value, notification === ExpNotification.ONLY_LEVEL_UP, newLevel)
          .then(() => {
            setTimeout(() => this.end(), 800 / Math.pow(2, globalScene.expGainsSpeed));
          });
      } else {
        this.end();
      }
    } else if (globalScene.expGainsSpeed < ExpGainsSpeed.SKIP) {
      globalScene.partyExpBar.showPokemonExp(pokemon, exp.value, false, newLevel).then(() => {
        setTimeout(() => this.end(), 500 / Math.pow(2, globalScene.expGainsSpeed));
      });
    } else {
      this.end();
    }
  }
}
