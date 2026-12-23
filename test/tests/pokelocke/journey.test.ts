import { getGameMode } from "#app/game-mode";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { countStopsAhead, getJourney } from "#pokelocke/run/journey";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import {
  consumeNextPokelockeBattle,
  getDueEncounterNode,
  getPokelockeBattleSequence,
  isTownDue,
  isWildStep,
  peekNextPokelockeBattle,
  settlePokelockeBattle,
} from "#pokelocke/run/run-progress";
import { TeamColumn } from "#pokelocke/ui/team-column";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("Pokelocke journey", () => {
  it("moves on by one stop at a time, from the first town to the Champion", () => {
    const session = createInitialPokelockeSessionData("journey");
    const { stops } = getJourney(session);
    const visited: number[] = [];
    while (peekNextPokelockeBattle(session)) {
      const node = getDueEncounterNode(session);
      if (node) {
        const { current } = getJourney(session);
        expect(["encounter", "friend"]).toContain(stops[current]);
        visited.push(current);
        session.progress.metEncounterNodeIds = [...(session.progress.metEncounterNodeIds ?? []), node.id];
      }
      if (isTownDue(session)) {
        const { current } = getJourney(session);
        expect(stops[current]).toBe("town");
        visited.push(current);
        session.progress.visitedTownNodeIds.push(peekNextPokelockeBattle(session)!.node.id);
      }
      const upcoming = getJourney(session).current;
      const battle = consumeNextPokelockeBattle(session)!;
      const { current } = getJourney(session);
      expect(current).toBe(upcoming);
      expect(stops[current] === "grass" || stops[current] === "legendary").toBe(isWildStep(battle));
      visited.push(current);
      settlePokelockeBattle(session);
    }
    expect(visited).toEqual(stops.map((_, index) => index));
    expect(getJourney(session).current).toBe(stops.length - 1);
    expect(stops.at(-1)).toBe("champion");
  });

  it("marks every gym, the Elite Four and the other special battles", () => {
    const session = createInitialPokelockeSessionData("signs");
    const { stops } = getJourney(session);
    const count = (kind: string) => stops.filter(stop => stop === kind).length;
    expect([count("gym"), count("doubleGym")]).toEqual([7, 1]);
    expect(count("eliteFour")).toBe(4);
    expect([count("evilTeam"), count("legendary"), count("champion")]).toEqual([1, 1, 1]);
    const battles = getPokelockeBattleSequence(session.generatedPlan).length;
    expect(stops).toHaveLength(battles + count("town") + count("encounter") + count("friend"));
    expect(count("encounter")).toBe(16);
  });

  it("shows everything up to the next town, and at the end up to the Champion", () => {
    for (let seed = 0; seed < 40; seed++) {
      const { stops } = getJourney(createInitialPokelockeSessionData(`ahead-${seed}`));
      stops.forEach((_, current) => {
        const last = current + countStopsAhead(stops, current);
        expect(stops.slice(current + 1, last)).not.toContain("town");
        expect(last === stops.length - 1 || stops[last] === "town").toBe(true);
        // It has to fit on the screen
        expect(last - current).toBeLessThanOrEqual(11);
      });
    }
  });
});

describe("Pokelocke team column", () => {
  let game: GameManager;

  beforeAll(() => {
    game = new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
  });

  it("keeps everyone in place through switches, until the next battle", () => {
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    scene.pokelocke = createInitialPokelockeSessionData("column");
    scene.newArena(BiomeId.GRASS);
    // Textures do not know their frames in tests
    const addSprite = scene.add.sprite.bind(scene.add);
    vi.spyOn(scene.add, "sprite").mockImplementation((...args) => {
      const icon = addSprite(...args);
      icon.texture = { ...icon.texture, has: () => true } as unknown as typeof icon.texture;
      return icon;
    });
    const party = scene.getPlayerParty();
    party.push(
      ...[SpeciesId.BULBASAUR, SpeciesId.CHARMANDER, SpeciesId.SQUIRTLE].map(species =>
        scene.addPlayerPokemon(getPokemonSpecies(species), 10),
      ),
    );
    const ids = party.map(({ id }) => id);
    const column = new TeamColumn(0, 0);
    column.sync(1);
    expect(column["order"]).toEqual(ids);

    party.reverse();
    column.sync(1);
    expect(column["order"]).toEqual(ids);
    column.sync(2);
    expect(column["order"]).toEqual(ids.toReversed());

    // Folded out by its arrow, where it has one
    expect(column.clickArrow(28, 20)).toBe(false);
    const battleColumn = new TeamColumn(0, 0, true);
    battleColumn.sync(1);
    expect(battleColumn.clickArrow(10, 20)).toBe(false);
    expect(battleColumn.clickArrow(28, 20)).toBe(true);
    battleColumn.sync(1);
    expect(battleColumn.clickArrow(28, 20)).toBe(false);
    expect(battleColumn.clickArrow(100, 20)).toBe(true);

    // Buried
    party.splice(2, 1);
    expect(() => column.sync(2)).not.toThrow();
  });
});
