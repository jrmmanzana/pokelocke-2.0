import { getGameMode } from "#app/game-mode";
import { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { movePokemon } from "#pokelocke/town/pc-visit";
import { type BoxChoice, BoxScreen } from "#pokelocke/ui/box-screen";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { BULBASAUR, CHARMANDER, SQUIRTLE, PIKACHU, EEVEE } = SpeciesId;

describe("Pokelocke box", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let session: PokelockeSessionData;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    session = createInitialPokelockeSessionData("box");
    scene.pokelocke = session;
    scene.newArena(BiomeId.GRASS);
    scene.startPokelockePrep();
    const create = (species: SpeciesId) => scene.addPlayerPokemon(getPokemonSpecies(species), 10);
    scene.getPlayerParty().push(create(BULBASAUR), create(CHARMANDER), create(SQUIRTLE));
    session.livingBox.push(new PokemonData(create(PIKACHU)), new PokemonData(create(EEVEE)));
  });

  const party = () => game.scene.getPlayerParty().map(pokemon => pokemon.species.speciesId);
  const box = () => session.livingBox.map(data => data.species);

  it.each([
    ["party", 0, "party", 2, [SQUIRTLE, CHARMANDER, BULBASAUR], [PIKACHU, EEVEE]],
    ["party", 0, "party", 5, [CHARMANDER, SQUIRTLE, BULBASAUR], [PIKACHU, EEVEE]],
    ["box", 0, "box", 1, [BULBASAUR, CHARMANDER, SQUIRTLE], [EEVEE, PIKACHU]],
    ["party", 1, "box", 0, [BULBASAUR, PIKACHU, SQUIRTLE], [CHARMANDER, EEVEE]],
    ["box", 1, "party", 0, [EEVEE, CHARMANDER, SQUIRTLE], [PIKACHU, BULBASAUR]],
    ["party", 0, "box", 9, [CHARMANDER, SQUIRTLE], [PIKACHU, EEVEE, BULBASAUR]],
    ["box", 0, "party", 4, [BULBASAUR, CHARMANDER, SQUIRTLE, PIKACHU], [EEVEE]],
  ] as const)("moves %s %i to %s %i", async (from, fromIndex, to, toIndex, newParty, newBox) => {
    await movePokemon(session, { kind: from, index: fromIndex }, { kind: to, index: toIndex });
    expect(party()).toEqual(newParty);
    expect(box()).toEqual(newBox);
  });

  it("returns the held item of whoever goes to the box to the bag", async () => {
    session.heldItemSlots.push({ pokemonId: game.scene.getPlayerParty()[1].id, itemId: "leftovers" });
    await movePokemon(session, { kind: "box", index: 0 }, { kind: "party", index: 1 });
    expect(session.heldItemSlots).toEqual([]);
    expect(session.bag).toContainEqual({ itemId: "leftovers", quantity: 1 });
  });

  describe("screen", () => {
    // The middle of the first party space, the first box space and an empty box space
    const PARTY_1 = [25, 40] as const;
    const BOX_1 = [120, 40] as const;
    const EMPTY = [210, 115] as const;
    let screen: BoxScreen;
    let choice: BoxChoice | undefined;

    beforeEach(async () => {
      choice = undefined;
      // Mocked game objects have no name
      for (const object of game.scene.ui.list) {
        object.name ??= "";
      }
      // Nor can they draw circles
      game.scene.add.circle ??= game.scene.add.rectangle as unknown as typeof game.scene.add.circle;
      // Nor do their textures know their frames
      const { sprite } = game.scene.add;
      vi.spyOn(game.scene.add, "sprite").mockImplementation((...args) => {
        const icon = sprite.apply(game.scene.add, args);
        icon.texture = { ...icon.texture, has: () => true } as unknown as typeof icon.texture;
        return icon;
      });
      screen = new BoxScreen(session);
      void screen.ask().then(picked => (choice = picked));
      await expect.poll(() => screen.isWaiting).toBe(true);
    });

    it("moves a Pokemon by dragging it", async () => {
      expect(screen.startDrag(...PARTY_1)).toBe(true);
      screen.drag(...BOX_1);
      screen.endDrag({ x: BOX_1[0], y: BOX_1[1] });
      await expect
        .poll(() => choice)
        .toEqual({
          kind: "move",
          from: { kind: "party", index: 0 },
          to: { kind: "box", index: 0 },
        });
    });

    it("puts it back when dropped nowhere, and has nothing to drag in an empty space", () => {
      expect(screen.startDrag(...EMPTY)).toBe(false);
      expect(screen.startDrag(...BOX_1)).toBe(true);
      screen.drag(300, 170);
      expect(screen.endDrag({ x: 300, y: 170 })).toBe(false);
      expect(screen.isWaiting).toBe(true);
      // Still an ordinary choice afterwards
      expect(screen.startDrag(...BOX_1)).toBe(true);
      screen.endDrag();
    });

    it("moves a Pokemon by picking it up and choosing a place", async () => {
      screen.pickUp({ kind: "party", index: 0 });
      expect(screen.startDrag(...BOX_1)).toBe(false);
      screen.processInput(Button.RIGHT);
      screen.processInput(Button.ACTION);
      await expect
        .poll(() => choice)
        .toEqual({
          kind: "move",
          from: { kind: "party", index: 0 },
          to: { kind: "party", index: 1 },
        });
    });

    it("lets go with the cancel button before leaving", () => {
      screen.pickUp({ kind: "party", index: 0 });
      screen.processInput(Button.CANCEL);
      expect(screen.isWaiting).toBe(true);
      screen.processInput(Button.CANCEL);
      expect(screen.isWaiting).toBe(false);
    });
  });
});
