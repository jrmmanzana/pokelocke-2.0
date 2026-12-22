import { GrowthRate, getLevelTotalExp } from "#data/exp";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { getLevelToCapMessage, type LevelToCapPokemon, levelPartyToCap } from "#pokelocke/town/level-to-cap";
import { describe, expect, it, vi } from "vitest";

function createPokemon(level: number, fainted = false): LevelToCapPokemon {
  return {
    id: level,
    level,
    exp: getLevelTotalExp(level, GrowthRate.MEDIUM_FAST),
    species: {
      growthRate: GrowthRate.MEDIUM_FAST,
    },
    isFainted: vi.fn(() => fainted),
    calculateStats: vi.fn(),
    updateInfo: vi.fn(async () => {}),
  };
}

function createSessionWithDeadPokemon(pokemon: LevelToCapPokemon): PokelockeSessionData {
  return {
    deathBox: [
      {
        pokemon: { id: pokemon.id } as PokelockeSessionData["deathBox"][number]["pokemon"],
        levelDied: pokemon.level,
        battleNodeId: "route-1",
      },
    ],
  } as PokelockeSessionData;
}

describe("levelPartyToCap", () => {
  it("raises conscious party members below the cap", async () => {
    const first = createPokemon(5);
    const second = createPokemon(9);

    const result = await levelPartyToCap([first, second], 10);

    expect(result).toEqual({ leveled: 2, alreadyAtCap: 0, skippedFainted: 0 });
    expect(first.level).toBe(10);
    expect(first.exp).toBe(getLevelTotalExp(10, GrowthRate.MEDIUM_FAST));
    expect(first.calculateStats).toHaveBeenCalledOnce();
    expect(first.updateInfo).toHaveBeenCalledWith(true);
    expect(second.level).toBe(10);
  });

  it("does not change fainted members or members already at the cap", async () => {
    const fainted = createPokemon(4, true);
    const capped = createPokemon(10);

    const result = await levelPartyToCap([fainted, capped], 10);

    expect(result).toEqual({ leveled: 0, alreadyAtCap: 1, skippedFainted: 1 });
    expect(fainted.level).toBe(4);
    expect(fainted.calculateStats).not.toHaveBeenCalled();
    expect(capped.level).toBe(10);
    expect(capped.calculateStats).not.toHaveBeenCalled();
  });

  it("does not level party members already recorded in the death box", async () => {
    const dead = createPokemon(5);

    const result = await levelPartyToCap([dead], 10, createSessionWithDeadPokemon(dead));

    expect(result).toEqual({ leveled: 0, alreadyAtCap: 0, skippedFainted: 1 });
    expect(dead.level).toBe(5);
    expect(dead.calculateStats).not.toHaveBeenCalled();
  });
});

describe("getLevelToCapMessage", () => {
  it("describes leveling work", () => {
    expect(getLevelToCapMessage({ leveled: 2, alreadyAtCap: 0, skippedFainted: 0 }, 10)).toBe(
      "2 party members reached Lv. 10.",
    );
  });

  it("describes exhausted parties", () => {
    expect(getLevelToCapMessage({ leveled: 0, alreadyAtCap: 0, skippedFainted: 1 }, 10)).toBe(
      "No conscious party members can train right now.",
    );
  });

  it("describes capped parties", () => {
    expect(getLevelToCapMessage({ leveled: 0, alreadyAtCap: 1, skippedFainted: 0 }, 10)).toBe(
      "The party is already at the Lv. 10 cap.",
    );
  });
});
