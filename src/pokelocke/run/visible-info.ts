/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { BattlerIndex } from "#enums/battler-index";
import { PERMANENT_STATS, Stat } from "#enums/stat";
import type { PlayerPokemon } from "#field/pokemon";
import { PokemonFormChangeItemModifier, PokemonHeldItemModifier } from "#modifiers/modifier";

/** The IV assumed for a Pokemon whose real ones are unknown. */
const AVERAGE_IV = 15;

/**
 * Let an opponent decide something with only the information a human opponent would have.
 * While `decide` runs, the player's Pokemon that have been in battle have average stats for their species and level
 * (their HP bar stays visible), their held items and unrevealed abilities do not exist,
 * and the action the player already picked for this turn is hidden.
 */
export function withVisibleInfo<T>(decide: () => T): T {
  if (!globalScene.gameMode?.isNuzlockeRoguelite || !globalScene.currentBattle) {
    return decide();
  }

  const { modifiers, currentBattle } = globalScene;
  const { turnCommands } = currentBattle;
  const restores = getKnownPlayerParty().map(hideDetails);
  globalScene.modifiers = modifiers.filter(
    m => !(m instanceof PokemonHeldItemModifier) || m instanceof PokemonFormChangeItemModifier,
  );
  currentBattle.turnCommands = Object.fromEntries(
    Object.entries(turnCommands).map(([index, command]) => [index, +index < BattlerIndex.ENEMY ? null : command]),
  );

  try {
    return decide();
  } finally {
    globalScene.modifiers = modifiers;
    currentBattle.turnCommands = turnCommands;
    for (const restore of restores) {
      restore();
    }
  }
}

/** The player's Pokemon that are in battle, or have been and can come back. */
export function getKnownPlayerParty(): PlayerPokemon[] {
  const { playerParticipantIds } = globalScene.currentBattle;
  return globalScene
    .getPlayerParty()
    .filter(member => member.isActive(true) || (playerParticipantIds.has(member.id) && !member.isFainted()));
}

function hideDetails(pokemon: PlayerPokemon): () => void {
  const { stats, hp, summonData } = pokemon;
  const { abilitySuppressed } = summonData;

  const { baseStats } = pokemon.getSpeciesForm(true);
  const hpRatio = pokemon.getHpRatio(true);
  pokemon.stats = PERMANENT_STATS.map(stat => {
    const value = Math.floor(((2 * baseStats[stat] + AVERAGE_IV) * pokemon.level) / 100);
    return stat === Stat.HP ? value + pokemon.level + 10 : value + 5;
  });
  if (stats[Stat.HP] === 1) {
    pokemon.stats[Stat.HP] = 1;
  }
  pokemon.hp = Math.max(1, Math.round(hpRatio * pokemon.stats[Stat.HP]));
  summonData.abilitySuppressed = abilitySuppressed || !isAbilityKnown(pokemon);

  return () => {
    pokemon.stats = stats;
    pokemon.hp = hp;
    summonData.abilitySuppressed = abilitySuppressed;
  };
}

/** An ability is known once it has shown itself, or if the species cannot have another. */
function isAbilityKnown(pokemon: PlayerPokemon): boolean {
  const { ability1, ability2, abilityHidden } = pokemon.getSpeciesForm(true);
  return pokemon.waveData.abilityRevealed || new Set([ability1, ability2, abilityHidden].filter(Boolean)).size === 1;
}
