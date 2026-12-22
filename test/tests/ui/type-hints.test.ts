import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { BattleButton } from "#pokelocke/ui/battle-button";
import { GameManager } from "#test/framework/game-manager";
import { FightUiHandler } from "#ui/fight-ui-handler";
import i18next from "i18next";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("UI - Type Hints", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({
      type: Phaser.HEADLESS,
    });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    game.settings.typeHints(true); //activate type hints
    game.override.battleStyle("single").startingLevel(100).startingWave(1).enemyMoveset(MoveId.SPLASH);
  });

  it("check immunity color", async () => {
    game.override
      .battleStyle("single")
      .startingLevel(100)
      .startingWave(1)
      .enemySpecies(SpeciesId.FLORGES)
      .enemyMoveset(MoveId.SPLASH)
      .moveset([MoveId.DRAGON_CLAW]);
    game.settings.typeHints(true); //activate type hints

    await game.classicMode.startBattle(SpeciesId.RAYQUAZA);

    game.onNextPrompt("CommandPhase", UiMode.COMMAND, () => {
      const { ui } = game.scene;
      const handler = ui.getHandler<FightUiHandler>();
      handler.processInput(Button.ACTION); // select "Fight"
    });

    game.onNextPrompt("CommandPhase", UiMode.FIGHT, () => {
      const { ui } = game.scene;
      const movesContainer = ui.getByName<Phaser.GameObjects.Container>(FightUiHandler.MOVES_CONTAINER_NAME);
      const dragonClawButton = movesContainer
        .getAll<BattleButton>()
        .find(button => button.name === i18next.t("move:dragonClaw.name"))!;

      expect.soft(dragonClawButton.detail).toMatch(/^x0 /);
      ui.getHandler().processInput(Button.ACTION);
    });
    await game.phaseInterceptor.to("CommandPhase");
  });

  it("check status move color", async () => {
    game.override.enemySpecies(SpeciesId.FLORGES).moveset([MoveId.GROWL]);

    await game.classicMode.startBattle(SpeciesId.RAYQUAZA);

    game.onNextPrompt("CommandPhase", UiMode.COMMAND, () => {
      const { ui } = game.scene;
      const handler = ui.getHandler<FightUiHandler>();
      handler.processInput(Button.ACTION); // select "Fight"
    });

    game.onNextPrompt("CommandPhase", UiMode.FIGHT, () => {
      const { ui } = game.scene;
      const movesContainer = ui.getByName<Phaser.GameObjects.Container>(FightUiHandler.MOVES_CONTAINER_NAME);
      const growlButton = movesContainer
        .getAll<BattleButton>()
        .find(button => button.name === i18next.t("move:growl.name"))!;

      expect.soft(growlButton.detail).not.toContain("x");
      ui.getHandler().processInput(Button.ACTION);
    });
    await game.phaseInterceptor.to("CommandPhase");
  });

  it("should show the proper hint for a move in doubles after one of the enemy pokemon faints", async () => {
    game.override
      .enemySpecies(SpeciesId.ABRA)
      .moveset([MoveId.SPLASH, MoveId.SHADOW_BALL, MoveId.SOAK])
      .enemyMoveset([MoveId.SPLASH, MoveId.MEMENTO])
      .battleStyle("double");

    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.MAGIKARP);
    game.move.select(MoveId.SPLASH);
    // Use soak to change type of remaining abra to water
    game.move.select(MoveId.SOAK, 1);

    await game.move.selectEnemyMove(MoveId.SPLASH);
    await game.move.selectEnemyMove(MoveId.MEMENTO);
    await game.toNextTurn();

    game.onNextPrompt("CommandPhase", UiMode.COMMAND, () => {
      const { ui } = game.scene;
      const handler = ui.getHandler<FightUiHandler>();
      handler.processInput(Button.ACTION); // select "Fight"
    });

    game.onNextPrompt("CommandPhase", UiMode.FIGHT, () => {
      const { ui } = game.scene;
      const movesContainer = ui.getByName<Phaser.GameObjects.Container>(FightUiHandler.MOVES_CONTAINER_NAME);
      const shadowBallButton = movesContainer
        .getAll<BattleButton>()
        .find(button => button.name === i18next.t("move:shadowBall.name"))!;
      expect.soft(shadowBallButton).toBeDefined();

      expect.soft(shadowBallButton.detail).toMatch(/^x1 /);
      ui.getHandler().processInput(Button.ACTION);
    });
    await game.phaseInterceptor.to("CommandPhase");
  });
});
