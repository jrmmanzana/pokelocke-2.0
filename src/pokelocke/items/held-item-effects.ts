/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { applyAbAttrs } from "#abilities/apply-ab-attrs";
import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { HitResult } from "#enums/hit-result";
import { MoveCategory } from "#enums/move-category";
import { MoveFlags } from "#enums/move-flags";
import type { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { type EffectiveStat, Stat } from "#enums/stat";
import type { Pokemon } from "#field/pokemon";
import { PokelockeHeldItemModifier } from "#modifiers/modifier";
import type { Move } from "#moves/move";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { BooleanHolder, toDmgValue } from "#utils/common";

/**
 * Battle effects of the held items that the engine itself does not have.
 * They follow the main series games (generation 9).
 */

const CHOICE_ITEMS: readonly string[] = ["choice-band", "choice-specs", "choice-scarf"];

/** Items that multiply one stat by 1.5. */
const STAT_ITEMS: Readonly<Record<string, EffectiveStat>> = {
  "choice-band": Stat.ATK,
  "choice-specs": Stat.SPATK,
  "choice-scarf": Stat.SPD,
  "assault-vest": Stat.SPDEF,
};

const LIFE_ORB_BOOST = 5324 / 4096;

function getItem(pokemon: Pokemon): PokelockeHeldItemModifier | undefined {
  return pokemon.getHeldItems().find(item => item instanceof PokelockeHeldItemModifier);
}

function holds(pokemon: Pokemon, itemId: string): boolean {
  return getItem(pokemon)?.itemId === itemId;
}

function say(pokemon: Pokemon, text: string): void {
  globalScene.phaseManager.queueMessage(`${getPokemonNameWithAffix(pokemon)} ${text}`);
}

function useUp(pokemon: Pokemon): void {
  const item = getItem(pokemon);
  if (item) {
    pokemon.loseHeldItem(item);
    globalScene.updateModifiers(pokemon.isPlayer());
  }
}

function hurt(pokemon: Pokemon, fraction: number, text: string): void {
  const cancelled = new BooleanHolder(false);
  applyAbAttrs("BlockNonDirectDamageAbAttr", { pokemon, cancelled });
  if (!cancelled.value && !pokemon.isFainted()) {
    say(pokemon, text);
    pokemon.damageAndUpdate(toDmgValue(pokemon.getMaxHp() / fraction), { result: HitResult.INDIRECT });
  }
}

export function getHeldItemStatMultiplier(pokemon: Pokemon, stat: EffectiveStat): number {
  const item = getItem(pokemon);
  return item && STAT_ITEMS[item.itemId] === stat ? 1.5 : 1;
}

/** Muscle Band and Wise Glasses. */
export function getHeldItemPowerMultiplier(user: Pokemon, target: Pokemon, move: Move): number {
  const itemId = getItem(user)?.itemId;
  if (itemId !== "muscle-band" && itemId !== "wise-glasses") {
    return 1;
  }
  const boosted = itemId === "muscle-band" ? MoveCategory.PHYSICAL : MoveCategory.SPECIAL;
  return user.getMoveCategory(target, move) === boosted ? 1.1 : 1;
}

/** Life Orb and Expert Belt. */
export function getHeldItemDamageMultiplier(user: Pokemon, effectiveness: number): number {
  switch (getItem(user)?.itemId) {
    case "life-orb":
      return LIFE_ORB_BOOST;
    case "expert-belt":
      return effectiveness > 1 ? 1.2 : 1;
    default:
      return 1;
  }
}

/** @returns Whether a Focus Sash saved the Pokemon, which uses it up */
export function tryFocusSash(pokemon: Pokemon): boolean {
  if (!pokemon.isFullHp() || pokemon.getMaxHp() <= 1 || !holds(pokemon, "focus-sash")) {
    return false;
  }
  say(pokemon, "hung on using its Focus Sash!");
  useUp(pokemon);
  return true;
}

/** Remember the first move used with a Choice item. */
export function lockChoiceMove(pokemon: Pokemon, moveId: MoveId): void {
  if (CHOICE_ITEMS.includes(getItem(pokemon)?.itemId ?? "")) {
    pokemon.tempSummonData.choiceMove ??= moveId;
  }
}

/** @returns Why the held item forbids this move, or `null` if it does not */
export function getHeldItemRestriction(pokemon: Pokemon, moveId: MoveId): string | null {
  const itemId = getItem(pokemon)?.itemId;
  if (!itemId) {
    return null;
  }
  if (itemId === "assault-vest" && allMoves[moveId].category === MoveCategory.STATUS) {
    return "The Assault Vest prevents status moves from being used!";
  }
  const { choiceMove } = pokemon.tempSummonData;
  if (
    CHOICE_ITEMS.includes(itemId)
    && choiceMove !== undefined
    && choiceMove !== moveId
    && pokemon.getMoveset().some(move => move.moveId === choiceMove)
  ) {
    return `The ${getPokelockeItemLabel(itemId)} only allows the use of ${allMoves[choiceMove].name}!`;
  }
  return null;
}

/** Items of the Pokemon that was just struck: Rocky Helmet and Weakness Policy. */
export function applyHeldItemsAfterHit(user: Pokemon, target: Pokemon, move: Move, result: HitResult): void {
  if (holds(target, "rocky-helmet") && move.doesFlagEffectApply({ flag: MoveFlags.MAKES_CONTACT, user, target })) {
    hurt(user, 6, "was hurt by the Rocky Helmet!");
  }
  if (result === HitResult.SUPER_EFFECTIVE && !target.isFainted() && holds(target, "weakness-policy")) {
    say(target, "used its Weakness Policy!");
    useUp(target);
    globalScene.phaseManager.unshiftNew(
      "StatStageChangePhase",
      target.getBattlerIndex(),
      true,
      [Stat.ATK, Stat.SPATK],
      2,
    );
  }
}

/** Life Orb takes its toll once the whole move is over. */
export function applyLifeOrbRecoil(user: Pokemon, move: Move): void {
  const isSheerForce = user.hasAbility(AbilityId.SHEER_FORCE) && move.chance > 0;
  if (move.is("AttackMove") && user.turnData.totalDamageDealt > 0 && !isSheerForce && holds(user, "life-orb")) {
    hurt(user, 10, "lost some of its HP!");
  }
}

export function applyBlackSludge(pokemon: Pokemon): void {
  if (!holds(pokemon, "black-sludge")) {
    return;
  }
  if (!pokemon.isOfType(PokemonType.POISON)) {
    hurt(pokemon, 8, "was hurt by its Black Sludge!");
  } else if (!pokemon.isFullHp()) {
    globalScene.phaseManager.unshiftNew(
      "PokemonHealPhase",
      pokemon.getBattlerIndex(),
      toDmgValue(pokemon.getMaxHp() / 16),
      `${getPokemonNameWithAffix(pokemon)} restored a little HP using its Black Sludge!`,
      true,
    );
  }
}
