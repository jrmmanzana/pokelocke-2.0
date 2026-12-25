/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { PokemonSpecies } from "#data/pokemon-species";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { TrainerSlot } from "#enums/trainer-slot";
import { TrainerVariant } from "#enums/trainer-variant";
import type { EnemyPokemon } from "#field/pokemon";
import { Trainer } from "#field/trainer";
import { PokemonMove } from "#moves/pokemon-move";
import { buildCompetitiveSet } from "#pokelocke/content/competitive-sets";
import { getLegendaryEncounter, isLegendary } from "#pokelocke/content/legendaries";
import { bringsWeather, teachPlaystyle } from "#pokelocke/content/playstyle-teams";
import { isCoop } from "#pokelocke/coop/owners";
import { createHeldItemModifier } from "#pokelocke/items/held-item-bridge";
import { getStyle, type Playstyle } from "#pokelocke/run/playstyles";
import { createPreparedEnemy } from "#pokelocke/run/prepared-set";
import { PokelockeNodeKind, type PokelockeNodePlan, type PokelockeTrainerPlan } from "#pokelocke/run/run-node";
import { type PokelockeBattlePlan, peekPreviousPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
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

/** Whether two Pokemon fight on each side. Two friends always fight side by side, except in a duel. */
export function isPlannedDouble(session: PokelockeSessionData, { step }: PokelockeBattlePlan): boolean {
  return !!step.opponent?.isPair || (isCoop(session) && !step.duel);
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

export function getPlannedEnemyLevels(battle: PokelockeBattlePlan): number[] {
  const { opponent, wildLevel = 5 } = battle.step;
  if (opponent) {
    return opponent.team.map(member => member.level);
  }
  const session = globalScene.pokelocke;
  // Two friends each have an encounter of their own, but there is only one of every legendary Pokemon.
  return isCoop(session) && !getLegendaryEncounter(session!, battle) ? [wildLevel, wildLevel] : [wildLevel];
}

/** The badges that the player has in a battle, which may still be far ahead. Everything besides gyms and routes is late. */
export function getBadgesByThen({ badgeNumber, badges }: PokelockeNodePlan): number {
  return badgeNumber === undefined ? (badges ?? 8) : badgeNumber - 1;
}

/** What a planned opponent has evolved into by the time of its battle. */
export function getPlannedSpecies(battle: PokelockeBattlePlan, index: number): PokemonSpecies {
  const { speciesId, level } = battle.step.opponent!.team[index];
  let species = getPokemonSpecies(speciesId);
  // This has to be the first thing that is rolled with this seed, as it is when the opponent is created.
  globalScene.executeWithSeedOffset(
    () => {
      species = getPokemonSpecies(species.getTrainerSpeciesForLevel(level, true));
    },
    (battle.waveIndex << 4) + index,
  );
  return species;
}

export function createPlannedEnemy(battle: PokelockeBattlePlan, index: number): EnemyPokemon {
  const { opponent } = battle.step;
  let enemy: EnemyPokemon;
  globalScene.executeWithSeedOffset(
    () => {
      if (opponent) {
        const { speciesId, level, teraType, set } = opponent.team[index];
        const slot = opponent.isPair && index % 2 === 1 ? TrainerSlot.TRAINER_PARTNER : TrainerSlot.TRAINER;
        if (set) {
          enemy = createPreparedEnemy(set, level, slot);
        } else {
          const species = getPokemonSpecies(getPokemonSpecies(speciesId).getTrainerSpeciesForLevel(level, true));
          enemy = globalScene.addEnemyPokemon(species, level, slot);
        }
        if (teraType !== undefined) {
          enemy.teraType = teraType;
        }
        if (set) {
          return;
        }
        const badges = getBadgesByThen(battle.node);
        const style = getStyle(opponent.playstyle ?? "balanced", badges);
        const isLead = index === 0;
        const picker = new SeededPicker(`${globalScene.pokelocke?.runSeed}-${opponent.id}-${index}-set`);
        const hasSet = hasCompetitiveSet(battle, index) && giveCompetitiveSet(enemy, picker, style, isLead);
        if (opponent.isBeginner) {
          keepBasicAttack(enemy);
        }
        if (opponent.playstyle) {
          teachPlaystyle(enemy, picker, style, isLead, bringsWeather(index, opponent.team.length), hasSet, badges);
        }
      } else {
        enemy = createWildPokemon(battle, getPlannedEnemyLevels(battle)[0], index);
      }
    },
    (battle.waveIndex << 4) + index,
  );
  return enemy!;
}

/** The aces of gym leaders and of the rival, and everyone from the last rival battle on, fight with real competitive sets. */
export function hasCompetitiveSet({ node, step }: PokelockeBattlePlan, index: number): boolean {
  const { opponent } = step;
  if (opponent?.threatBand !== "boss") {
    return false;
  }
  if (step.isRival) {
    return node.kind === PokelockeNodeKind.VICTORY_ROAD || index === opponent.team.length - 1;
  }
  switch (node.kind) {
    case PokelockeNodeKind.ELITE_FOUR:
    case PokelockeNodeKind.CHAMPION:
      return true;
    case PokelockeNodeKind.GYM:
      // Aces come last, and each leader of a pair has one.
      return index >= opponent.team.length - (opponent.isPair ? 2 : 1);
    default:
      return false;
  }
}

/** Leave a Pokemon with the first attack that it learns, such as Tackle. */
function keepBasicAttack(enemy: EnemyPokemon): void {
  const attack = enemy
    .getLevelMoves(1, true)
    .map(([, moveId]) => new PokemonMove(moveId))
    .find(move => move.getMove().category !== MoveCategory.STATUS);
  enemy.moveset = [attack ?? new PokemonMove(MoveId.TACKLE)];
}

/** Without a set that suits its level, a Pokemon keeps the moves that it was created with. */
function giveCompetitiveSet(enemy: EnemyPokemon, picker: SeededPicker, style: Playstyle, isLead: boolean): boolean {
  const set = buildCompetitiveSet(enemy, picker, style, isLead);
  if (!set) {
    return false;
  }
  enemy.moveset = set.moves.map(moveId => new PokemonMove(moveId));

  const { ability1, ability2, abilityHidden } = enemy.getSpeciesForm(true);
  const abilities = [ability1, ability2, abilityHidden];
  const options = set.abilities.filter(ability => abilities.includes(ability));
  if (options.length > 0) {
    enemy.abilityIndex = abilities.indexOf(picker.pick(options));
  }

  const categories = new Set(enemy.moveset.map(move => move.getMove().category));
  const isPhysical = categories.has(MoveCategory.PHYSICAL);
  if (isPhysical !== categories.has(MoveCategory.SPECIAL)) {
    const isFast = set.role.startsWith("Fast") || set.role === "Setup Sweeper";
    enemy.setNature(isPhysical ? (isFast ? Nature.JOLLY : Nature.ADAMANT) : isFast ? Nature.TIMID : Nature.MODEST);
  }
  return true;
}

/** Items are planned before the moves are known, so swap those that would do nothing. */
export function getSuitableItem(itemId: string, enemy: EnemyPokemon): string {
  const categories = enemy.moveset.map(move => move.getMove().category);
  if (itemId === "assault-vest" && categories.includes(MoveCategory.STATUS)) {
    return "leftovers";
  }
  if (itemId === "muscle-band" && !categories.includes(MoveCategory.PHYSICAL)) {
    return "wise-glasses";
  }
  if (itemId === "wise-glasses" && !categories.includes(MoveCategory.SPECIAL)) {
    return "muscle-band";
  }
  return itemId;
}

function createWildPokemon(battle: PokelockeBattlePlan, level: number, index: number): EnemyPokemon {
  const { waveIndex } = battle;
  const legendary = globalScene.pokelocke ? getLegendaryEncounter(globalScene.pokelocke, battle) : null;
  if (legendary) {
    return globalScene.addEnemyPokemon(legendary, level, TrainerSlot.NONE);
  }
  const owned = new Set(globalScene.pokelocke?.caughtFamilies);
  if (index > 0) {
    owned.add(globalScene.currentBattle.enemyParty[0].species.getRootSpeciesId(true));
  }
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
  const battle = getCurrentPokelockeBattle();
  const team = battle?.step.opponent?.team ?? [];
  team.forEach((member, index) => {
    const enemy = globalScene.getEnemyParty()[index];
    if (!battle || !member.heldItemId || !enemy) {
      return;
    }
    const isPlanned = hasCompetitiveSet(battle, index) || !!battle.step.opponent?.playstyle;
    const itemId = isPlanned ? getSuitableItem(member.heldItemId, enemy) : member.heldItemId;
    const modifier = createHeldItemModifier(itemId, enemy);
    if (modifier) {
      globalScene.addEnemyModifier(modifier, true, true);
    }
  });
}
