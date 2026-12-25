import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { fitsPlaystyle } from "#pokelocke/content/playstyle-teams";
import { getReminderLevel } from "#pokelocke/rules/move-levels";
import { createPlannedEnemy } from "#pokelocke/run/battle-setup";
import { describeOpposition } from "#pokelocke/run/opposition-report";
import { HAZARD_BADGES, HAZARDS, PLAYSTYLES, WEATHER_USES } from "#pokelocke/run/playstyles";
import { createInitialPokelockeSessionData, generatePokelockeRunPlan } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence, type PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const SEEDS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"];

describe("Pokelocke playstyles", () => {
  it("belong to gym leaders, the League and the boss of the evil team, and to nobody else", () => {
    for (const seed of SEEDS) {
      for (const { node, step } of getPokelockeBattleSequence(generatePokelockeRunPlan(seed))) {
        if (step.opponent) {
          const isPlanner = step.opponent.threatBand === "boss" && step.id !== "evil-team-admin";
          expect(step.opponent.playstyle !== undefined, `${node.id} ${step.id}`).toBe(isPlanner);
        }
      }
    }
  });

  it("differ within a run", () => {
    for (const seed of SEEDS) {
      const styles = getPokelockeBattleSequence(generatePokelockeRunPlan(seed)).map(
        ({ step }) => step.opponent?.playstyle,
      );
      expect(new Set(styles.filter(Boolean)).size, seed).toBeGreaterThanOrEqual(3);
    }
  });

  it("decide who is on the teams of the League", () => {
    for (const seed of SEEDS) {
      const league = generatePokelockeRunPlan(seed).nodes.filter(({ kind }) =>
        [PokelockeNodeKind.ELITE_FOUR, PokelockeNodeKind.CHAMPION].includes(kind),
      );
      for (const { opponent } of league.flatMap(({ steps }) => steps)) {
        const style = PLAYSTYLES[opponent!.playstyle!];
        const fitting = opponent!.team.filter(({ speciesId }) => fitsPlaystyle(speciesId, style));
        expect(fitting.length, `${seed} ${opponent!.id} ${style.id}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  describe("in battle", () => {
    let phaserGame: Phaser.Game;
    let game: GameManager;

    beforeAll(() => {
      phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
    });

    beforeEach(async () => {
      game = new GameManager(phaserGame);
      await game.classicMode.startBattle(SpeciesId.SNORLAX);
      game.scene.gameMode.isNuzlockeRoguelite = true;
      game.scene.pokelocke = createInitialPokelockeSessionData("alpha");
      game.scene.pokelocke.badges = 8;
    });

    function getBattle(id: string): PokelockeBattlePlan {
      return getPokelockeBattleSequence(game.scene.pokelocke!.generatedPlan).find(({ step }) => step.id === id)!;
    }

    it("teach the team of a gym leader what it needs", () => {
      const battle = getBattle("gym-8-leader");
      const { opponent } = battle.step;
      opponent!.playstyle = "stall";
      opponent!.team = [SpeciesId.FERROSEED, SpeciesId.SHELLDER, SpeciesId.CHANSEY].map(speciesId => ({
        speciesId,
        level: 58,
      }));
      const [lead, member] = [0, 1].map(index =>
        createPlannedEnemy(battle, index).moveset.map(({ moveId }) => allMoves[moveId]),
      );
      expect(lead.some(move => move.hasAttr("AddArenaTrapTagAttr"))).toBe(true);
      expect(member.map(({ id }) => id)).toEqual(expect.arrayContaining([MoveId.TOXIC, MoveId.PROTECT]));
      expect(member.filter(({ category }) => category !== MoveCategory.STATUS).length).toBeGreaterThanOrEqual(2);
    });

    it("do not set hazards before Defog is on sale, and the town knows who does", () => {
      const { pokelocke } = game.scene;
      let withHazards = 0;
      for (const seed of SEEDS) {
        Object.assign(pokelocke!, createInitialPokelockeSessionData(seed));
        for (const battle of getPokelockeBattleSequence(pokelocke!.generatedPlan)) {
          const { opponent } = battle.step;
          const { badgeNumber } = battle.node;
          if (badgeNumber === undefined || !opponent?.playstyle || opponent.isPair) {
            continue;
          }
          pokelocke!.badges = badgeNumber - 1;
          const label = `${seed} ${opponent.id} ${opponent.playstyle}`;
          const report = describeOpposition(battle.node);
          expect(report, label).toContain("Famous for");
          const hasHazards = opponent.team.some((_, index) =>
            createPlannedEnemy(battle, index).moveset.some(({ moveId }) => HAZARDS.includes(moveId)),
          );
          if (badgeNumber <= HAZARD_BADGES) {
            expect(hasHazards, label).toBe(false);
          }
          if (report.includes("hazards")) {
            expect(hasHazards, label).toBe(true);
            withHazards++;
          }
        }
      }
      expect(withHazards).toBeGreaterThan(2);
    });

    it("bring the weather with an ability, if there is one", () => {
      const battle = getBattle("gym-8-leader");
      const { opponent } = battle.step;
      opponent!.playstyle = "sand";
      opponent!.team = [SpeciesId.HIPPOPOTAS, SpeciesId.DRILBUR, SpeciesId.RHYHORN].map(speciesId => ({
        speciesId,
        level: 58,
      }));
      expect(createPlannedEnemy(battle, 0).getAbility().id).toBe(AbilityId.SAND_STREAM);
      expect(createPlannedEnemy(battle, 1).getAbility().id).toBe(AbilityId.SAND_RUSH);
    });

    it("give every weather team its weather, from the first gym on", () => {
      const { pokelocke } = game.scene;
      let teams = 0;
      for (const seed of SEEDS) {
        Object.assign(pokelocke!, createInitialPokelockeSessionData(seed));
        for (const battle of getPokelockeBattleSequence(pokelocke!.generatedPlan)) {
          const { opponent } = battle.step;
          const style = opponent?.playstyle && PLAYSTYLES[opponent.playstyle];
          if (!style || style.weatherType === undefined) {
            continue;
          }
          const { setters } = WEATHER_USES[style.weatherType]!;
          const bringers = opponent.team.filter((_, index) => {
            const enemy = createPlannedEnemy(battle, index);
            return (
              setters.includes(enemy.getAbility().id)
              || enemy.moveset.some(({ moveId }) => style.leadMoves.flat().includes(moveId))
            );
          });
          expect(bringers.length, `${seed} ${opponent.id} ${style.id}`).toBeGreaterThan(0);
          teams++;
        }
      }
      expect(teams).toBeGreaterThan(5);
    });

    it("leave out Explosion and the like", () => {
      const battle = getBattle("gym-8-leader");
      const { opponent } = battle.step;
      opponent!.playstyle = "balanced";
      opponent!.team = [SpeciesId.GEODUDE, SpeciesId.KOFFING, SpeciesId.ROGGENROLA].map(speciesId => ({
        speciesId,
        level: 58,
      }));
      for (const index of [0, 1]) {
        const { moveset } = createPlannedEnemy(battle, index);
        expect(moveset.length).toBeGreaterThanOrEqual(3);
        expect(moveset.some(move => move.getMove().hasAttr("SacrificialAttr"))).toBe(false);
      }
    });

    it("never teach a move too early, and always leave an attack", () => {
      for (const battle of getPokelockeBattleSequence(game.scene.pokelocke!.generatedPlan)) {
        const { opponent } = battle.step;
        if (!opponent?.playstyle) {
          continue;
        }
        const style = PLAYSTYLES[opponent.playstyle];
        const wanted = [...style.moves, ...style.leadMoves].flat();
        opponent.team.forEach((_, index) => {
          const enemy = createPlannedEnemy(battle, index);
          const label = `${opponent.id} ${SpeciesId[enemy.species.speciesId]}`;
          const ids = enemy.moveset.map(({ moveId }) => moveId);
          // The engine deals out some TM moves by rules of its own.
          const playstyle = opponent.playstyle!;
          delete opponent.playstyle;
          const usual = createPlannedEnemy(battle, index).moveset.map(({ moveId }) => moveId);
          opponent.playstyle = playstyle;
          expect(new Set(ids).size, label).toBe(ids.length);
          expect(
            ids.some(id => allMoves[id].category !== MoveCategory.STATUS),
            label,
          ).toBe(true);
          expect(ids, label).not.toContain(MoveId.EXPLOSION);
          for (const id of ids.filter(moveId => wanted.includes(moveId) && !usual.includes(moveId))) {
            if (!allMoves[id].hasAttr("WeatherChangeAttr")) {
              expect(getReminderLevel(enemy, id), `${label} ${MoveId[id]}`).toBeLessThanOrEqual(enemy.level);
            }
          }
        });
      }
    });
  });
});
