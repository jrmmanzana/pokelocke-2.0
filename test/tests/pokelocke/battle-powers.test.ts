import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { getBattlePowerWeights, grantBattlePowers } from "#pokelocke/rules/battle-powers";
import { createZMove } from "#pokelocke/rules/z-moves";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import type { BattlePowerId, PokelockeSessionData } from "#pokelocke/run/run-state";
import { beforeAll, describe, expect, it } from "vitest";

const SEEDS = Array.from({ length: 400 }, (_, index) => `power-${index}`);

let run: PokelockeSessionData;
beforeAll(() => {
  run = createInitialPokelockeSessionData("powers");
});

function getPowers(runSeed: string, badges: number, team: SpeciesId[]) {
  const session = { ...run, runSeed, badges };
  grantBattlePowers(session, team);
  return session.battlePowers!;
}

describe("Pokelocke battle powers", () => {
  it("come twice in every run, and a third time in a few", () => {
    const team = [SpeciesId.CHARIZARD];
    expect(SEEDS.every(seed => getPowers(seed, 3, team).length === 0)).toBe(true);
    expect(SEEDS.every(seed => getPowers(seed, 4, team).length === 1)).toBe(true);
    const late = SEEDS.map(seed => getPowers(seed, 8, team));
    expect(SEEDS.every(seed => getPowers(seed, 7, team).length === 2)).toBe(true);
    expect(late.every(powers => powers.length >= 2 && new Set(powers).size === powers.length)).toBe(true);
    const share = late.filter(({ length }) => length === 3).length / SEEDS.length;
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.2);
  });

  it("catch up in a run that was saved when not everybody got two", () => {
    const session = { ...run, badges: 7, battlePowers: ["tera"] as BattlePowerId[] };
    grantBattlePowers(session, [SpeciesId.BIDOOF]);
    expect(session.battlePowers).toEqual(["tera", "zmove"]);
  });

  it("wait with the third if nobody can use what is left", () => {
    const third = SEEDS.filter(seed => getPowers(seed, 8, [SpeciesId.CHARIZARD]).length === 3);
    expect(third.every(seed => getPowers(seed, 8, [SpeciesId.BIDOOF]).length === 2)).toBe(true);
  });

  it("are only handed out once", () => {
    const session = createInitialPokelockeSessionData("once");
    session.badges = 4;
    expect(grantBattlePowers(session, [SpeciesId.RATTATA])).toHaveLength(1);
    expect(grantBattlePowers(session, [SpeciesId.RATTATA])).toEqual([]);
  });

  it("favour what the team can use, and never give what it cannot", () => {
    const count = (team: SpeciesId[], power: string) =>
      SEEDS.filter(seed => getPowers(seed, 4, team)[0] === power).length / SEEDS.length;
    expect(count([SpeciesId.LUCARIO], "mega")).toBeGreaterThan(0.5);
    expect(count([SpeciesId.LUCARIO], "dynamax")).toBe(0);
    expect(count([SpeciesId.LAPRAS], "dynamax")).toBeGreaterThan(0.5);
    expect(count([SpeciesId.BIDOOF], "mega") + count([SpeciesId.BIDOOF], "dynamax")).toBe(0);
  });

  it("have to work right away, so evolutions still to come do not count", () => {
    const getOffer = (owned: BattlePowerId[], team: SpeciesId[]) =>
      getBattlePowerWeights(owned, team).map(([power]) => power);
    expect(getOffer([], [SpeciesId.CHARIZARD])).toEqual(["mega", "dynamax", "tera", "zmove"]);
    expect(getOffer(["mega"], [SpeciesId.CHARIZARD])).not.toContain("mega");
    expect(getOffer([], [SpeciesId.CHARMANDER])).toEqual(["tera", "zmove"]);
  });
});

describe("Pokelocke Z-Moves", () => {
  const user = {} as Pokemon;

  it.each([
    [MoveId.FLAMETHROWER, "Inferno Overdrive", 175],
    [MoveId.TACKLE, "Breakneck Blitz", 100],
    [MoveId.HYPER_BEAM, "Breakneck Blitz", 200],
    [MoveId.BULLET_SEED, "Bloom Doom", 140],
    [MoveId.SEISMIC_TOSS, "All-Out Pummeling", 100],
    [MoveId.LOW_KICK, "All-Out Pummeling", 160],
    [MoveId.FISSURE, "Tectonic Rage", 180],
  ])("turn move %i into %s with %i power", (moveId, name, power) => {
    const base = new PokemonMove(moveId);
    const move = createZMove(user, base)!;
    expect(move.getMove()).toMatchObject({ power, accuracy: -1, id: moveId, type: base.getMove().type });
    expect(move.getMove().category).toBe(base.getMove().category);
    expect(move.getMovePp()).toBe(base.getMovePp());
    expect(move.getName()).toMatch(new RegExp(`^${name}$|name$`));
    expect(base.getMove().power).not.toBe(power);
  });

  it("need an attack", () => {
    expect(createZMove(user, new PokemonMove(MoveId.SWORDS_DANCE))).toBeNull();
    expect(createZMove(user, new PokemonMove(MoveId.STRUGGLE))).toBeNull();
  });
});
