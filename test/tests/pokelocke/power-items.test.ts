import { getGameMode } from "#app/game-mode";
import { pokemonEvolutions } from "#balance/pokemon-evolutions";
import { BiomeId } from "#enums/biome-id";
import { Command } from "#enums/command";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { addPokelockeBagItem, equipPokelockeHeldItem, getPokelockeBagQuantity } from "#pokelocke/items/bag";
import { createHeldItemModifier } from "#pokelocke/items/held-item-bridge";
import { getPokelockeItemDefinition, TERA_SHARDS, Z_CRYSTALS } from "#pokelocke/items/item-catalog";
import { useMaxMushrooms, useTeraShard } from "#pokelocke/items/power-items";
import { getBattleForms } from "#pokelocke/rules/battle-forms";
import { getUsablePowers } from "#pokelocke/rules/battle-powers";
import { canMakeUseOf, getMissingPowerItems, getUsefulPowerItems, grantPowerItems } from "#pokelocke/rules/power-gifts";
import { buryFaintedPokemon } from "#pokelocke/run/living-box";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import type { BattlePowerId, PokelockeSessionData } from "#pokelocke/run/run-state";
import { getSellPrice } from "#pokelocke/town/shop-inventory";
import { getTownShop } from "#pokelocke/town/town-shop";
import { PokemonData } from "#system/pokemon-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Items for the battle powers", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let session: PokelockeSessionData;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    start("items");
    game.scene.newArena(BiomeId.GRASS);
  });

  function start(seed: string, ...powers: BattlePowerId[]): void {
    session = createInitialPokelockeSessionData(seed);
    session.battlePowers = powers;
    game.scene.pokelocke = session;
  }

  function create(species: SpeciesId, ...moves: MoveId[]): PlayerPokemon {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(species), 50);
    pokemon.moveset = moves.map(moveId => new PokemonMove(moveId));
    return pokemon;
  }

  function setParty(...team: PlayerPokemon[]): void {
    const party = game.scene.getPlayerParty();
    party.splice(0, party.length, ...team);
  }

  it("lets somebody in the party Mega Evolve right away", () => {
    for (let seed = 0; seed < 20; seed++) {
      start(`mega-${seed}`, "mega");
      const [lucario, pidgey] = [create(SpeciesId.LUCARIO), create(SpeciesId.PIDGEY)];
      setParty(pidgey, lucario);
      session.livingBox.push(new PokemonData(create(SpeciesId.GENGAR)));
      expect(getUsablePowers(lucario)).toEqual([]);
      expect(grantPowerItems(session)).toEqual([{ power: "mega", itemId: "lucarionite" }]);
      expect(getUsablePowers(lucario)).toEqual([]);
      equipPokelockeHeldItem(session, lucario.id, "lucarionite");
      expect(getUsablePowers(lucario)).toEqual([Command.MEGA]);
      expect(getUsablePowers(pidgey)).toEqual([]);
      expect(grantPowerItems(session)).toEqual([]);
      expect(getMissingPowerItems(session)).toEqual(["gengarite"]);
    }
  });

  it("takes the box if nobody in the party can use it, and waits for somebody if need be", () => {
    session.battlePowers = ["mega"];
    setParty(create(SpeciesId.PIDGEY));
    expect(grantPowerItems(session)).toEqual([]);
    session.livingBox.push(new PokemonData(create(SpeciesId.GENGAR)));
    expect(grantPowerItems(session)).toEqual([{ power: "mega", itemId: "gengarite" }]);
  });

  it("only opens the Mega Evolution that the stone is for", () => {
    session.battlePowers = ["mega"];
    const charizard = create(SpeciesId.CHARIZARD);
    setParty(charizard);
    for (const letter of ["y", "x"]) {
      addPokelockeBagItem(session, `charizardite-${letter}`, 1);
      equipPokelockeHeldItem(session, charizard.id, `charizardite-${letter}`);
      expect(getBattleForms(charizard, "mega").map(({ formKey }) => formKey)).toEqual([`mega-${letter}`]);
    }
    expect(getPokelockeBagQuantity(session, "charizardite-y")).toBe(1);
  });

  it("uses up Max Mushrooms on one Pokemon", () => {
    session.battlePowers = ["dynamax"];
    const [first, second] = [create(SpeciesId.LAPRAS), create(SpeciesId.LAPRAS)];
    setParty(first, second);
    expect(grantPowerItems(session)).toEqual([{ power: "dynamax", itemId: "max-mushrooms" }]);
    expect(getUsablePowers(first)).toEqual([]);
    expect(useMaxMushrooms(session, first)).toBe(true);
    expect(getPokelockeBagQuantity(session, "max-mushrooms")).toBe(0);
    expect(getUsablePowers(first)).toEqual([Command.DYNAMAX]);
    expect(getUsablePowers(second)).toEqual([]);
    expect(getMissingPowerItems(session)).toEqual(["max-mushrooms"]);
  });

  it("brings a Z-Crystal for an attack that somebody in the party has", () => {
    for (let seed = 0; seed < 20; seed++) {
      start(`crystal-${seed}`, "zmove");
      const vulpix = create(SpeciesId.VULPIX, MoveId.EMBER, MoveId.TAIL_WHIP);
      const squirtle = create(SpeciesId.SQUIRTLE, MoveId.WATER_GUN);
      setParty(vulpix, squirtle);
      const [{ itemId }] = grantPowerItems(session);
      expect(["firium-z", "waterium-z"]).toContain(itemId);
      const [user, other] = itemId === "firium-z" ? [vulpix, squirtle] : [squirtle, vulpix];
      expect(canMakeUseOf(session, itemId, other)).toBe(false);
      expect(getUsablePowers(user)).toEqual([]);
      equipPokelockeHeldItem(session, user.id, itemId);
      expect(getUsablePowers(user)).toEqual([Command.Z_MOVE]);
      expect(getUsablePowers(other)).toEqual([]);
    }
  });

  it("counts what is held, and lets everybody have a crystal of their own", () => {
    session.battlePowers = ["zmove"];
    const [vulpix, growlithe] = [SpeciesId.VULPIX, SpeciesId.GROWLITHE].map(id => create(id, MoveId.EMBER));
    setParty(vulpix, growlithe);
    grantPowerItems(session);
    equipPokelockeHeldItem(session, vulpix.id, "firium-z");
    expect(getMissingPowerItems(session)).toEqual(["firium-z"]);
    addPokelockeBagItem(session, "firium-z", 1);
    expect(getMissingPowerItems(session)).toEqual([]);
  });

  it("goes back to the bag when its holder faints, unlike other held items", () => {
    const team = [create(SpeciesId.LUCARIO), create(SpeciesId.VULPIX), create(SpeciesId.PIDGEY)];
    setParty(...team);
    const items = ["lucarionite", "firium-z", "leftovers"];
    items.forEach((itemId, index) => {
      addPokelockeBagItem(session, itemId, 1);
      equipPokelockeHeldItem(session, team[index].id, itemId);
      team[index].hp = 0;
    });
    expect(buryFaintedPokemon(session)).toHaveLength(3);
    expect(session.heldItemSlots).toEqual([]);
    expect(items.map(itemId => getPokelockeBagQuantity(session, itemId))).toEqual([1, 1, 0]);
  });

  it("cannot be knocked off or stolen while it is held", () => {
    const lucario = create(SpeciesId.LUCARIO);
    for (const itemId of ["lucarionite", "fightinium-z"]) {
      expect(createHeldItemModifier(itemId, lucario)?.isTransferable).toBe(false);
    }
    expect(createHeldItemModifier("life-orb", lucario)?.isTransferable).toBe(true);
  });

  it("changes the Tera Type of one Pokemon with a shard", () => {
    session.battlePowers = ["tera"];
    const vulpix = create(SpeciesId.VULPIX);
    setParty(vulpix);
    expect(vulpix.teraType).toBe(PokemonType.FIRE);
    const [{ itemId }] = grantPowerItems(session);
    expect([...TERA_SHARDS.values()]).toContain(itemId);
    addPokelockeBagItem(session, "ghost-tera-shard", 2);
    expect(useTeraShard(session, vulpix, "ghost-tera-shard")).toBe(true);
    expect(vulpix.getTeraType()).toBe(PokemonType.GHOST);
    // It has that type now, so another one is kept.
    expect(useTeraShard(session, vulpix, "ghost-tera-shard")).toBe(false);
    expect(getPokelockeBagQuantity(session, "ghost-tera-shard")).toBeGreaterThan(0);
  });

  it("keeps the Tera Type among the types of a Pokemon when it evolves, unless a shard changed it", async () => {
    const evolve = async (teraType: PokemonType) => {
      const eevee = create(SpeciesId.EEVEE);
      eevee.teraType = teraType;
      const evolution = pokemonEvolutions[SpeciesId.EEVEE].find(({ speciesId }) => speciesId === SpeciesId.VAPOREON)!;
      await eevee.evolve(evolution, eevee.getSpeciesForm());
      return eevee.teraType;
    };
    expect(await evolve(PokemonType.NORMAL)).toBe(PokemonType.WATER);
    expect(await evolve(PokemonType.GHOST)).toBe(PokemonType.GHOST);
  });

  it("are for sale later, only for the powers of the run", () => {
    const { pokelocke: system } = game.scene.gameData;
    const team = [create(SpeciesId.LUCARIO, MoveId.AURA_SPHERE), create(SpeciesId.GENGAR, MoveId.SHADOW_BALL)];
    const getStock = (...powers: BattlePowerId[]) =>
      Array.from({ length: 60 }, (_, index) => {
        start(`shop-${index}`, ...powers);
        setParty(...team);
        return getTownShop(session, system, [], getUsefulPowerItems(session)).powerItems;
      });
    expect(getStock().flat()).toEqual([]);
    const stones = getStock("mega");
    expect(new Set(stones.flat())).toEqual(new Set(["lucarionite", "gengarite"]));
    expect(stones.some(({ length }) => length === 0)).toBe(true);
    expect(new Set(getStock("zmove").flat())).toEqual(new Set(["fightinium-z", "ghostium-z"]));
    expect(getStock("tera").every(({ length }) => length <= 2)).toBe(true);
  });

  it("cannot be sold", () => {
    for (const itemId of ["lucarionite", "max-mushrooms", ...Z_CRYSTALS.values(), ...TERA_SHARDS.values()]) {
      expect(getPokelockeItemDefinition(itemId)).not.toBeNull();
      expect(getSellPrice(itemId)).toBe(0);
    }
  });
});
