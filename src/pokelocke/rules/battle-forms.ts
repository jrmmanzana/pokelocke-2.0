/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import { pokemonFormChanges, type SpeciesFormChange } from "#data/pokemon-forms";
import { SpeciesFormKey } from "#enums/species-form-key";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { hasEatenMushrooms, holdsMegaStone } from "#pokelocke/items/power-items";

export type BattleFormKind = "mega" | "dynamax";

const FORM_KEYS: Readonly<Record<BattleFormKind, readonly string[]>> = {
  mega: [SpeciesFormKey.MEGA, SpeciesFormKey.MEGA_X, SpeciesFormKey.MEGA_Y, SpeciesFormKey.PRIMAL],
  dynamax: [SpeciesFormKey.GIGANTAMAX, SpeciesFormKey.GIGANTAMAX_SINGLE, SpeciesFormKey.GIGANTAMAX_RAPID],
};

function getFormChanges(speciesId: SpeciesId, kind: BattleFormKind): SpeciesFormChange[] {
  const changes = Object.hasOwn(pokemonFormChanges, speciesId) ? pokemonFormChanges[speciesId] : [];
  return changes.filter(({ formKey, trigger }) => {
    return FORM_KEYS[kind].includes(formKey) && trigger instanceof SpeciesFormChangeItemTrigger && trigger.active;
  });
}

export function hasBattleForm(speciesId: SpeciesId, kind: BattleFormKind): boolean {
  return getFormChanges(speciesId, kind).length > 0;
}

/** The forms that a species can take on from another one, whether or not the player has what it takes. */
export function getFormsFor(speciesId: SpeciesId, formKey: string, kind: BattleFormKind): SpeciesFormChange[] {
  return getFormChanges(speciesId, kind).filter(({ preFormKey }) => preFormKey === formKey);
}

/** The forms that a Pokemon can take on for a battle right now. A few have two Mega Evolutions. */
export function getBattleForms(pokemon: PlayerPokemon, kind: BattleFormKind): SpeciesFormChange[] {
  const { pokelocke } = globalScene;
  return getFormsFor(pokemon.species.speciesId, pokemon.getFormKey(), kind).filter(
    change =>
      (kind === "mega" ? holdsMegaStone(pokemon, change) : !!pokelocke && hasEatenMushrooms(pokelocke, pokemon.id))
      && change.conditions.every(({ predicate }) => predicate(pokemon)),
  );
}

/** What each transformed Pokemon has to turn back into. */
const originals = new Map<number, { speciesId: SpeciesId; formKey: string; abilityIndex: number }>();
const chosenForms = new WeakMap<PlayerPokemon, SpeciesFormChange>();

export function chooseBattleForm(pokemon: PlayerPokemon, form: SpeciesFormChange): void {
  chosenForms.set(pokemon, form);
}

/** Take on the chosen form, or the only one there is. @returns The form change to play */
export function startBattleForm(pokemon: PlayerPokemon, kind: BattleFormKind): SpeciesFormChange | undefined {
  const forms = getBattleForms(pokemon, kind);
  const chosen = chosenForms.get(pokemon);
  const form = chosen && forms.includes(chosen) ? chosen : forms[0];
  if (form) {
    originals.set(pokemon.id, {
      speciesId: pokemon.species.speciesId,
      formKey: pokemon.getFormKey(),
      abilityIndex: pokemon.abilityIndex,
    });
  }
  return form;
}

/** Turn everybody back once the battle is over, with the same share of their HP. */
export async function endBattleForms(party: readonly PlayerPokemon[]): Promise<void> {
  for (const pokemon of party) {
    const original = originals.get(pokemon.id);
    if (!original || original.speciesId !== pokemon.species.speciesId || !(pokemon.isMega() || pokemon.isMax())) {
      continue;
    }
    const ratio = pokemon.getHpRatio(true);
    await pokemon.changeForm({ formKey: original.formKey } as SpeciesFormChange);
    pokemon.abilityIndex = original.abilityIndex;
    pokemon.calculateStats();
    pokemon.hp = Math.ceil(ratio * pokemon.getMaxHp());
    await pokemon.updateInfo(true);
  }
  originals.clear();
}
