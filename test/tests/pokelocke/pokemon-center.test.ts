/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { healParty } from "#pokelocke/town/pokemon-center";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Pokelocke Pokemon Center", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemyMoveset(MoveId.SPLASH)
      .moveset(MoveId.SPLASH);
    await game.classicMode.startBattle(SpeciesId.SNORLAX, SpeciesId.PIKACHU);
  });

  it.each([
    StatusEffect.POISON,
    StatusEffect.TOXIC,
    StatusEffect.PARALYSIS,
    StatusEffect.BURN,
    StatusEffect.FREEZE,
  ] as const)("should cure status %i of the whole party before the game is saved", effect => {
    const party = game.scene.getPlayerParty();
    for (const pokemon of party) {
      pokemon.doSetStatus(effect);
      pokemon.hp = 1;
      pokemon.moveset[0].ppUsed = 3;
    }

    healParty();

    for (const pokemon of party) {
      expect(new PokemonData(pokemon).status).toBeNull();
      expect(pokemon.hp).toBe(pokemon.getMaxHp());
      expect(pokemon.moveset[0].ppUsed).toBe(0);
    }
  });

  it("should wake up the party", () => {
    const pikachu = game.scene.getPlayerParty()[1];
    pikachu.doSetStatus(StatusEffect.SLEEP, 3);

    healParty();

    expect(pikachu.status).toBeNull();
  });

  it("should leave the fallen alone", () => {
    const pikachu = game.scene.getPlayerParty()[1];
    pikachu.hp = 0;
    pikachu.doSetStatus(StatusEffect.FAINT);

    healParty();

    expect(pikachu.hp).toBe(0);
    expect(pikachu.status?.effect).toBe(StatusEffect.FAINT);
  });
});
