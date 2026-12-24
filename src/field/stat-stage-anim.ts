/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";

/** Arrows that run over a Pokemon whose stat stages rise or fall. */
export function playStatStageAnim(pokemon: Pokemon, isUp: boolean, onComplete: () => void): void {
  pokemon.enableMask();
  const pokemonMaskSprite = pokemon.maskSprite;
  const isPlayer = pokemon.isPlayer();
  const scale = pokemon.getSpriteScale() * globalScene.field.scale;

  const tileX = (isPlayer ? 106 : 236) * scale;
  const tileY = ((isPlayer ? 148 : 84) + (isUp ? 160 : 0)) * scale;
  const tileWidth = 156 * scale;
  const tileHeight = 316 * scale;

  // On increase, show the red sprite located at ATK
  // On decrease, show the blue sprite located at SPD
  const spriteColor = Stat[isUp ? Stat.ATK : Stat.SPD].toLowerCase();
  const statSprite = globalScene.add.tileSprite(tileX, tileY, tileWidth, tileHeight, "battle_stats", spriteColor);
  statSprite.setPipeline(globalScene.fieldSpritePipeline);
  statSprite.setAlpha(0);
  statSprite.setScale(6);
  statSprite.setOrigin(0.5, 1);

  globalScene.playSound(`se/stat_${isUp ? "up" : "down"}`);

  statSprite.setMask(new Phaser.Display.Masks.BitmapMask(globalScene, pokemonMaskSprite ?? undefined));

  globalScene.tweens.add({
    targets: statSprite,
    duration: 250,
    alpha: 0.8375,
    onComplete: () => {
      globalScene.tweens.add({
        targets: statSprite,
        delay: 1000,
        duration: 250,
        alpha: 0,
      });
    },
  });

  globalScene.tweens.add({
    targets: statSprite,
    duration: 1500,
    y: `${isUp ? "-" : "+"}=${160 * 6}`,
  });

  globalScene.time.delayedCall(1750, () => {
    pokemon.disableMask();
    onComplete();
  });
}
