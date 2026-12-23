/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerVariant } from "#enums/trainer-variant";
import type { EnemyPokemon } from "#field/pokemon";
import { Trainer } from "#field/trainer";
import { getLegendaryEncounter, isLegendary } from "#pokelocke/content/legendaries";
import { createHeldItemModifier } from "#pokelocke/items/held-item-bridge";
import type { PokelockeTrainerPlan } from "#pokelocke/run/run-node";
import { type PokelockeBattlePlan, peekPreviousPokelockeBattle } from "#pokelocke/run/run-progress";
import { trainerConfigs } from "#trainers/trainer-config";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** How many times to reroll a wild encounter that breaks the dupes clause before giving up. */
const MAX_ENCOUNTER_REROLLS = 60;

/** The battle being fought right now, or `null` outside of a Pokelocke run. */
export function getCurrentPokelockeBattle(): PokelockeBattlePlan | null {
  return globalScene.gameMode.isNuzlockeRoguelite && globalScene.pokelocke
    ? peekPreviousPokelockeBattle(globalScene.pokelocke)
    : null;
}

export function createPlannedTrainer(plan: PokelockeTrainerPlan): Trainer {
  if (plan.isPair) {
    return new Trainer(plan.trainerType, TrainerVariant.DOUBLE, undefined, plan.nameKey, plan.partnerNameKey);
  }
  const config = trainerConfigs[plan.trainerType];
  return new Trainer(
    plan.trainerType,
    plan.female && config.hasGenders ? TrainerVariant.FEMALE : TrainerVariant.DEFAULT,
    undefined,
    plan.nameKey,
  );
}

export function getPlannedEnemyLevels({ step }: PokelockeBattlePlan): number[] {
  return step.opponent ? step.opponent.team.map(member => member.level) : [step.wildLevel ?? 5];
}

export function createPlannedEnemy(battle: PokelockeBattlePlan, index: number): EnemyPokemon {
  const { opponent } = battle.step;
  let enemy: EnemyPokemon;
  globalScene.executeWithSeedOffset(
    () => {
      if (opponent) {
        const { speciesId, level, teraType } = opponent.team[index];
        const species = getPokemonSpecies(getPokemonSpecies(speciesId).getTrainerSpeciesForLevel(level, true));
        enemy = globalScene.addEnemyPokemon(
          species,
          level,
          opponent.isPair && index % 2 === 1 ? TrainerSlot.TRAINER_PARTNER : TrainerSlot.TRAINER,
        );
        if (teraType !== undefined) {
          enemy.teraType = teraType;
        }
      } else {
        enemy = createWildPokemon(battle, getPlannedEnemyLevels(battle)[0]);
      }
    },
    (battle.waveIndex << 4) + index,
  );
  return enemy!;
}

function createWildPokemon(battle: PokelockeBattlePlan, level: number): EnemyPokemon {
  const { waveIndex } = battle;
  const legendary = globalScene.pokelocke ? getLegendaryEncounter(globalScene.pokelocke, battle) : null;
  if (legendary) {
    return globalScene.addEnemyPokemon(legendary, level, TrainerSlot.NONE);
  }
  const owned = new Set(globalScene.pokelocke?.caughtFamilies);
  // The region map promised odds for this time of day.
  globalScene.arena.updatePoolsForTimeOfDay();
  let species = globalScene.arena.randomSpecies(waveIndex, level);
  for (let i = 0; i < MAX_ENCOUNTER_REROLLS; i++) {
    if (!isLegendary(species) && !owned.has(species.getRootSpeciesId(true))) {
      break;
    }
    species = globalScene.arena.randomSpecies(waveIndex, level);
  }
  return globalScene.addEnemyPokemon(species, level, TrainerSlot.NONE);
}

/** Give planned enemies their held items. Wild Pokemon never carry any. */
export function addPlannedEnemyItems(): void {
  const team = getCurrentPokelockeBattle()?.step.opponent?.team ?? [];
  team.forEach((member, index) => {
    const enemy = globalScene.getEnemyParty()[index];
    const modifier = member.heldItemId && enemy ? createHeldItemModifier(member.heldItemId, enemy) : null;
    if (modifier) {
      globalScene.addEnemyModifier(modifier, true, true);
    }
  });
}
