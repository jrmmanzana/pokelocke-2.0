import { type GrowthRate, getLevelTotalExp } from "#data/exp";
import { getPokelockeDeadPokemonIds } from "#pokelocke/run/death-box";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

export interface LevelToCapPokemon {
  id: number;
  level: number;
  exp: number;
  species: {
    growthRate: GrowthRate;
  };
  isFainted(): boolean;
  calculateStats(): void;
  updateInfo(instant?: boolean): Promise<void>;
}

export interface LevelToCapResult {
  leveled: number;
  alreadyAtCap: number;
  skippedFainted: number;
}

export function createEmptyLevelToCapResult(): LevelToCapResult {
  return {
    leveled: 0,
    alreadyAtCap: 0,
    skippedFainted: 0,
  };
}

export async function levelPartyToCap(
  party: LevelToCapPokemon[],
  levelCap: number,
  session?: PokelockeSessionData | null,
): Promise<LevelToCapResult> {
  const result = createEmptyLevelToCapResult();
  const updates: Promise<void>[] = [];
  const deadPokemonIds = getPokelockeDeadPokemonIds(session);

  for (const pokemon of party) {
    if (pokemon.isFainted() || deadPokemonIds.has(pokemon.id)) {
      result.skippedFainted++;
      continue;
    }

    if (pokemon.level >= levelCap) {
      result.alreadyAtCap++;
      continue;
    }

    pokemon.level = levelCap;
    pokemon.exp = getLevelTotalExp(levelCap, pokemon.species.growthRate);
    pokemon.calculateStats();
    updates.push(pokemon.updateInfo(true));
    result.leveled++;
  }

  await Promise.all(updates);

  return result;
}

export function getLevelToCapMessage(result: LevelToCapResult, levelCap: number): string {
  if (result.leveled > 0) {
    return `${result.leveled} party member${result.leveled === 1 ? "" : "s"} reached Lv. ${levelCap}.`;
  }

  if (result.skippedFainted > 0 && result.alreadyAtCap === 0) {
    return "No conscious party members can train right now.";
  }

  return `The party is already at the Lv. ${levelCap} cap.`;
}
