import { AbilityId } from "#enums/ability-id";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getItemOdds, getItemRarity, rollItem } from "#pokelocke/content/item-odds";
import { canUseAbilityCapsule, useAbilityCapsule } from "#pokelocke/items/ability-capsule";
import { addPokelockeBagItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getHeldItemStock } from "#pokelocke/town/shop-inventory";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { describe, expect, it } from "vitest";

const SEEDS = Array.from({ length: 150 }, (_, index) => `odds-${index}`);

/** Every held or special item won in many runs, with the badges at the time. */
function getPrizes() {
  return SEEDS.flatMap(seed => {
    const session = createInitialPokelockeSessionData(seed);
    session.badges = 0;
    return getPokelockeBattleSequence(session.generatedPlan).flatMap(battle => {
      const finds = getBattleFinds(session, battle).map(({ itemId }) => ({ itemId, badges: session.badges }));
      session.badges += battle.endsNode && battle.node.badgeNumber ? 1 : 0;
      return finds.filter(({ itemId }) =>
        ["heldItem", "special"].includes(getPokelockeItemDefinition(itemId)!.category),
      );
    });
  });
}

describe("Pokelocke item odds", () => {
  it("add up for prizes, and only ever get better", () => {
    for (const source of ["trainer", "boss"] as const) {
      for (const badges of [0, 2, 4, 6, 8]) {
        const { common, uncommon, rare, epic } = getItemOdds(source, badges);
        expect(common + uncommon + rare + epic).toBe(100);
        expect(rare).toBeGreaterThanOrEqual(getItemOdds(source, Math.max(badges - 2, 0)).rare);
      }
    }
  });

  it("keep powerful items out of the first two gyms, and make them a late treat", () => {
    const prizes = getPrizes();
    const isRare = ({ itemId }: { itemId: string }) => ["rare", "epic"].includes(getItemRarity(itemId));
    expect(prizes.filter(prize => prize.badges < 2 && isRare(prize))).toEqual([]);
    const late = prizes.filter(({ badges }) => badges >= 6);
    expect(late.filter(isRare).length / late.length).toBeGreaterThan(0.25);
    const capsules = prizes.filter(({ itemId }) => itemId === "ability-capsule").length / SEEDS.length;
    expect(capsules).toBeGreaterThan(0.1);
    expect(capsules).toBeLessThan(1);
  });

  it("follow the promised percentages", () => {
    const picker = new SeededPicker("percentages");
    const rolls = Array.from({ length: 4000 }, () => rollItem(picker, getHeldItemStock(true), "trainer", 6)!);
    const share = rolls.filter(itemId => getItemRarity(itemId) === "rare").length / rolls.length;
    expect(share).toBeCloseTo(getItemOdds("trainer", 6).rare / 100, 1);
    expect(rollItem(picker, ["choice-band"], "trainer", 0)).toBeNull();
  });
});

describe("Pokelocke Ability Capsule", () => {
  function createPatient(speciesId: SpeciesId, abilityIndex = 0): PlayerPokemon {
    const species = getPokemonSpecies(speciesId);
    return {
      abilityIndex,
      getSpeciesForm: () => species,
      getAbility: () => ({ id: species.getAbility(abilityIndex) }),
    } as unknown as PlayerPokemon;
  }

  it("unlocks the hidden ability once", () => {
    const session = createInitialPokelockeSessionData("capsule");
    const blaziken = createPatient(SpeciesId.BLAZIKEN);
    expect(useAbilityCapsule(session, blaziken)).toBe(false);
    addPokelockeBagItem(session, "ability-capsule", 2);
    expect(useAbilityCapsule(session, blaziken)).toBe(true);
    expect(getPokemonSpecies(SpeciesId.BLAZIKEN).getAbility(blaziken.abilityIndex)).toBe(AbilityId.SPEED_BOOST);
    expect(useAbilityCapsule(session, blaziken)).toBe(false);
    expect(getPokelockeBagQuantity(session, "ability-capsule")).toBe(1);
  });

  it("is of no use without a hidden ability", () => {
    expect(canUseAbilityCapsule(createPatient(SpeciesId.GENGAR))).toBe(
      getPokemonSpecies(SpeciesId.GENGAR).abilityHidden !== AbilityId.NONE,
    );
    expect(canUseAbilityCapsule(createPatient(SpeciesId.ROTOM))).toBe(false);
  });
});
