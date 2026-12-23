import { globalScene } from "#app/global-scene";
import { getLevelRelExp, getLevelTotalExp } from "#data/exp";
import { ExpGainsSpeed } from "#enums/exp-gains-speed";
import { Stat } from "#enums/stat";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import type { BattleInfoParamList } from "#ui/battle-info";
import { BattleInfo, BOX_BLEED } from "#ui/battle-info";
import { addTextObject } from "#ui/text";
import { getLocalizedSpriteKey } from "#utils/common";

export class PlayerBattleInfo extends BattleInfo {
  protected player: true = true;
  protected hpText: Phaser.GameObjects.Text;
  protected expBarLabel: Phaser.GameObjects.Image;

  override get statOrder(): Stat[] {
    return [Stat.ATK, Stat.DEF, Stat.SPATK, Stat.SPDEF, Stat.ACC, Stat.EVA, Stat.SPD];
  }

  override getTextureName(): string {
    return this.mini ? "pbinfo_player_mini" : "pbinfo_player";
  }

  override constructTypeIcons(): void {
    this.type1Icon = globalScene.add.sprite(-147, -17, "pbinfo_player_type1").setName("icon_type_1").setOrigin(0);
    this.type2Icon = globalScene.add.sprite(-147, -1, "pbinfo_player_type2").setName("icon_type_2").setOrigin(0);
    this.type3Icon = globalScene.add.sprite(-162, -17, "pbinfo_player_type").setName("icon_type_3").setOrigin(0);
    this.add([this.type1Icon, this.type2Icon, this.type3Icon]);
  }

  constructor() {
    const posParams: BattleInfoParamList = {
      nameTextX: -115,
      nameTextY: -15.2,
      levelContainerX: -12,
      levelContainerY: -15.2,
      hpBarX: -61,
      hpBarY: -1,
      statBox: {
        xOffset: 8,
        paddingX: 4,
        statOverflow: 1,
      },
    };
    super(Math.floor(globalScene.scaledCanvas.width) - 10, -72, true, posParams);

    this.box.x = BOX_BLEED;
    this.statsBox.x = BOX_BLEED;

    this.hpText = addTextObject(-12, 9.5, "", TextStyle.BATTLE_INFO).setName("text_hp").setOrigin(1, 0.5);

    // The HP must be beneath the stat container for overlay to display properly
    this.addAt(this.hpText, this.getIndex(this.statsContainer));

    const expBarLabel = globalScene.add
      .image(-91, 20, getLocalizedSpriteKey("overlay_exp_label"))
      .setName("overlay_exp_label")
      .setOrigin(1, 1);

    const expBar = globalScene.add.image(-98, 18, "overlay_exp").setName("overlay_exp").setOrigin(0);
    // Below the stats, which take the place of everything else
    this.addAt([expBarLabel, expBar], this.getIndex(this.statsContainer));

    const expMaskRect = globalScene.make
      .graphics({})
      .setScale(6)
      .fillStyle(0xffffff)
      .beginPath()
      .fillRect(127, 126, 85, 2);

    const expMask = expMaskRect.createGeometryMask();

    expBar.setMask(expMask);

    this.expBarLabel = expBarLabel;
    this.expBar = expBar;
    this.expMaskRect = expMaskRect;
  }

  override initInfo(pokemon: PlayerPokemon): void {
    super.initInfo(pokemon);
    this.setHpNumbers(pokemon.hp, pokemon.getMaxHp());
    this.expMaskRect.x = (pokemon.levelExp / getLevelTotalExp(pokemon.level, pokemon.species.growthRate)) * 510;
    this.lastExp = pokemon.exp;
    this.lastLevelExp = pokemon.levelExp;

    this.statValuesContainer.setPosition(8, 7);
  }

  override setMini(mini: boolean): void {
    if (this.mini === mini) {
      return;
    }

    this.mini = mini;

    this.box.setTexture(this.getTextureName());
    this.statsBox.setTexture(`${this.getTextureName()}_stats`);

    if (this.player) {
      this.y -= 12 * (mini ? 1 : -1);
      this.baseY = this.y;
    }

    const offsetElements = [
      this.nameText,
      this.genderText,
      this.teraIcon,
      this.splicedIcon,
      this.shinyIcon,
      this.statusIndicator,
      this.levelContainer,
    ];
    offsetElements.forEach(el => (el.y += 1.5 * (mini ? -1 : 1)));

    [this.type1Icon, this.type2Icon, this.type3Icon].forEach(el => {
      el.x += 4 * (mini ? 1 : -1);
      el.y += -8 * (mini ? 1 : -1);
    });

    this.statValuesContainer.x += 2 * (mini ? 1 : -1);
    this.statValuesContainer.y += -7 * (mini ? 1 : -1);

    const toggledElements = [this.hpText, this.expBarLabel, this.expBar];
    toggledElements.forEach(el => el.setVisible(!mini));
  }

  /**
   * Updates the Hp Number text (that is the "HP/Max HP" text that appears below the player's health bar)
   * while the health bar is tweening.
   * @param pokemon - The Pokemon the health bar belongs to.
   */
  protected override onHpTweenUpdate(pokemon: PlayerPokemon): void {
    const tweenHp = Math.ceil(this.hpBar.scaleX * pokemon.getMaxHp());
    this.setHpNumbers(tweenHp, pokemon.getMaxHp());
    this.lastHp = tweenHp;
    this.updateHpFrame();
  }

  updatePokemonExp(pokemon: PlayerPokemon, instant?: boolean, levelDurationMultiplier = 1): Promise<void> {
    const levelUp = this.lastLevel < pokemon.level;
    const relLevelExp = getLevelRelExp(this.lastLevel + 1, pokemon.species.growthRate);
    const levelExp = levelUp ? relLevelExp : pokemon.levelExp;
    let ratio = relLevelExp ? levelExp / relLevelExp : 0;
    if (this.lastLevel >= globalScene.getMaxExpLevel(true)) {
      ratio = levelUp ? 1 : 0;
      instant = true;
    }
    const durationMultiplier = Phaser.Tweens.Builders.GetEaseFunction("Sine.easeIn")(
      1 - Math.max(this.lastLevel - 100, 0) / 150,
    );
    let duration =
      this.visible && !instant
        ? ((levelExp - this.lastLevelExp) / relLevelExp)
          * BattleInfo.EXP_GAINS_DURATION_BASE
          * durationMultiplier
          * levelDurationMultiplier
        : 0;
    const speed = globalScene.expGainsSpeed;
    if (speed && speed >= ExpGainsSpeed.DEFAULT) {
      duration = speed >= ExpGainsSpeed.SKIP ? ExpGainsSpeed.DEFAULT : duration / Math.pow(2, speed);
    }
    if (ratio === 1) {
      this.lastLevelExp = 0;
      this.lastLevel++;
    } else {
      this.lastExp = pokemon.exp;
      this.lastLevelExp = pokemon.levelExp;
    }
    if (duration) {
      globalScene.playSound("se/exp");
    }
    return new Promise(resolve => {
      globalScene.tweens.add({
        targets: this.expMaskRect,
        ease: "Sine.easeIn",
        x: ratio * 510,
        duration,
        onComplete: () => {
          if (!globalScene) {
            return resolve();
          }
          if (duration) {
            globalScene.sound.stopByKey("se/exp");
          }
          if (ratio === 1) {
            globalScene.playSound("se/level_up");
            this.setLevel(this.lastLevel);
            globalScene.time.delayedCall(500 * levelDurationMultiplier, () => {
              this.expMaskRect.x = 0;
              this.updateInfo(pokemon, instant).then(() => resolve());
            });
            return;
          }
          resolve();
        },
      });
    });
  }

  /**
   * Updates the info on the info bar.
   *
   * In addition to performing all the steps of {@linkcode BattleInfo.updateInfo},
   * it also updates the EXP Bar
   */
  override async updateInfo(pokemon: PlayerPokemon, instant?: boolean): Promise<void> {
    await super.updateInfo(pokemon, instant);
    const isLevelCapped = pokemon.level >= globalScene.getMaxExpLevel();
    const oldLevelCapped = this.lastLevelCapped;
    this.lastLevelCapped = isLevelCapped;

    if (this.lastExp !== pokemon.exp || this.lastLevel !== pokemon.level) {
      this.lastLevel = Math.min(this.lastLevel, pokemon.level);
      const durationMultiplier = Math.max(
        Phaser.Tweens.Builders.GetEaseFunction("Cubic.easeIn")(1 - Math.min(pokemon.level - this.lastLevel, 10) / 10),
        0.1,
      );
      await this.updatePokemonExp(pokemon, false, durationMultiplier);
    } else if (isLevelCapped !== oldLevelCapped) {
      this.setLevel(pokemon.level);
    }
  }

  /**
   * Set the HP numbers text, that is the "HP/Max HP" text that appears below the player's health bar.
   * @param hp - The current HP of the player.
   * @param maxHp - The maximum HP of the player.
   */
  setHpNumbers(hp: number, maxHp: number): void {
    if (!globalScene) {
      return;
    }
    this.hpText.setText(`${hp}/${maxHp}`);
  }

  /**
   * Show the level
   *
   * Overrides the default implementation to handle displaying level capped numbers in red.
   * @param level - The level to display
   */
  override setLevel(level: number): void {
    super.setLevel(level, level >= globalScene.getMaxExpLevel());
  }
}
