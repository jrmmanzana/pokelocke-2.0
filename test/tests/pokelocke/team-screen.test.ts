import { Button } from "#enums/buttons";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { SummaryScreen } from "#pokelocke/ui/summary-screen";
import { TeamScreen, type TeamScreenOptions } from "#pokelocke/ui/team-screen";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Team screen", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let team: PlayerPokemon[];
  const onDone = vi.fn();

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.MAGIKARP, SpeciesId.ABRA, SpeciesId.PIDGEY);
    team = game.scene.getPlayerParty();
    onDone.mockClear();
  });

  function open(options: Partial<TeamScreenOptions> = {}): TeamScreen {
    const screen = new TeamScreen({ title: "Switch", team, index: 1, action: "Send out", ...options });
    screen.browse(onDone);
    return screen;
  }

  function click(screen: TeamScreen, index: number): void {
    const spot = screen.getHotspots()[index];
    if (!spot.selected) {
      spot.select();
    }
    screen.getHotspots()[index].confirm?.();
  }

  it("needs a second press to pick someone", () => {
    const screen = open();
    screen.processInput(Button.DOWN);
    screen.processInput(Button.ACTION);
    expect(onDone).not.toHaveBeenCalled();
    screen.processInput(Button.ACTION);
    expect(onDone).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("goes back one step at a time", () => {
    const screen = open();
    screen.processInput(Button.ACTION);
    screen.processInput(Button.CANCEL);
    expect(onDone).not.toHaveBeenCalled();
    screen.processInput(Button.CANCEL);
    expect(onDone).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("refuses whoever can't be picked, and leaving when a pick is needed", () => {
    const screen = open({ canLeave: false, getObstacle: (_, index) => (index === 1 ? "Fainted" : null) });
    screen.processInput(Button.ACTION);
    expect(screen.processInput(Button.ACTION)).toBe(false);
    screen.processInput(Button.CANCEL);
    expect(screen.processInput(Button.CANCEL)).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("keeps a clicked Pokemon while the mouse crosses the others", () => {
    const screen = open();
    click(screen, 2);
    // Pointing at a row does nothing when it counts as selected.
    expect(screen.getHotspots()[1].selected).toBe(true);
    click(screen, team.length);
    expect(onDone).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("shows the summary of a Pokemon, and comes back to whoever was on show last", () => {
    const screen = open();
    screen.processInput(Button.ACTION);
    screen.processInput(Button.DOWN);
    screen.processInput(Button.ACTION);
    // The summary is open now, so this goes on to the next Pokemon.
    screen.processInput(Button.RIGHT);
    screen.processInput(Button.CANCEL);
    expect(onDone).not.toHaveBeenCalled();
    screen.processInput(Button.ACTION);
    screen.processInput(Button.ACTION);
    expect(onDone).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("has a cancel button after the last Pokemon", () => {
    const screen = open({ index: team.length - 1 });
    screen.processInput(Button.DOWN);
    screen.processInput(Button.ACTION);
    expect(onDone).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("moves through two columns", () => {
    const screen = open({ index: 0 });
    const getSelected = () => screen.getHotspots().findIndex(({ selected }) => selected);
    screen.processInput(Button.RIGHT);
    expect(getSelected()).toBe(1);
    expect(screen.processInput(Button.RIGHT)).toBe(false);
    screen.processInput(Button.LEFT);
    screen.processInput(Button.DOWN);
    expect(getSelected()).toBe(2);
    screen.processInput(Button.UP);
    expect(getSelected()).toBe(0);
  });

  it("renames a Pokemon", async () => {
    const { ui } = game.scene;
    vi.spyOn(ui, "revertMode").mockResolvedValue(true);
    let submit: (nickname: string) => void = () => {};
    vi.spyOn(ui, "setOverlayMode").mockImplementation(async (_mode, { buttonActions }) => {
      submit = buttonActions[0];
    });
    const screen = open();
    screen.processInput(Button.ACTION);
    screen.processInput(Button.DOWN);
    screen.processInput(Button.DOWN);
    screen.processInput(Button.ACTION);
    submit(btoa("Uri"));
    await expect.poll(() => team[1].getNameToRender()).toBe("Uri");
    // The menu is closed again, so this opens it.
    screen.processInput(Button.ACTION);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows what a move does when pointing at it in the summary", () => {
    team[0].moveset = [new PokemonMove(MoveId.SPLASH), new PokemonMove(MoveId.TACKLE)];
    const summary = new SummaryScreen(team, 0);
    summary.browse(vi.fn());
    const move = () => summary.getHotspots().at(-team[0].moveset.length)!;
    expect(move().selected).toBe(false);
    move().select();
    expect(move().selected).toBe(true);
    // Back up to the ability, and then on to somebody else
    summary.processInput(Button.UP);
    expect(move().selected).toBe(false);
    summary.processInput(Button.RIGHT);
    expect(summary.index).toBe(1);
  });
});
