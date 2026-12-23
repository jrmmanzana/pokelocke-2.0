import { Button } from "#enums/buttons";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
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
    screen.processInput(Button.DOWN);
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

  it("gives everyone who is out a place of their own", () => {
    for (const leadCount of [1, 2]) {
      const spots = open({ leadCount }).getHotspots().slice(0, team.length);
      expect(spots.filter(({ x }) => x < 100)).toHaveLength(leadCount);
      expect(new Set(spots.map(({ x, y }) => `${x},${y}`)).size).toBe(team.length);
    }
  });
});
