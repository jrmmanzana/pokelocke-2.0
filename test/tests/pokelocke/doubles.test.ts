import { getGameMode } from "#app/game-mode";
import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { BiomeId } from "#enums/biome-id";
import { Command } from "#enums/command";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import type { EnemyPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { DOUBLE_GYM_BADGES } from "#pokelocke/content/gym-plan";
import { GYM_PAIRS } from "#pokelocke/content/trainer-plan";
import { createBattleOffer } from "#pokelocke/encounters/battle-offers";
import { meetAtEndOf } from "#pokelocke/encounters/road-encounter";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { createPlannedEnemy, getCurrentPokelockeBattle } from "#pokelocke/run/battle-setup";
import { pickSwitch } from "#pokelocke/run/boss-moves";
import { getJourney } from "#pokelocke/run/journey";
import { describeOpposition } from "#pokelocke/run/opposition-report";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { endsInDoubleBattle, PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getDueEncounterNode, getPokelockeBattleSequence, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SEEDS = Array.from({ length: 60 }, (_, index) => `double-${index}`);

/** Win everything up to the encounter at the end of a route. */
function goToEncounter(session: PokelockeSessionData, routeId: string): PokelockeNodePlan {
  const battles = getPokelockeBattleSequence(session.generatedPlan);
  const index = battles.findIndex(({ node, endsNode }) => node.id === routeId && endsNode) + 1;
  session.progress.nextBattleIndex = index;
  session.progress.settledBattleIndex = index;
  session.badges = battles.slice(0, index).filter(({ node, endsNode }) => endsNode && node.badgeNumber).length;
  return getDueEncounterNode(session)!;
}

const getDuoRoutes = ({ generatedPlan: { nodes } }: PokelockeSessionData) =>
  nodes.filter(({ encounter }) => encounter === "duo");

describe("Pokelocke double battles", () => {
  it("are at exactly one gym, led by a pair", () => {
    const badges = new Set<number>();
    for (const seed of SEEDS) {
      const { gymTypes, nodes } = createInitialPokelockeSessionData(seed).generatedPlan;
      const gyms = nodes.filter(endsInDoubleBattle);
      expect(gyms, seed).toHaveLength(1);
      const [gym] = gyms;
      expect(gym.kind).toBe(PokelockeNodeKind.GYM);
      expect(DOUBLE_GYM_BADGES).toContain(gym.badgeNumber);
      expect(gymTypes[gym.badgeNumber! - 1]).toBe(gym.type);
      expect(new Set(gymTypes).size).toBe(8);
      const { trainerType, team } = gym.steps.at(-1)!.opponent!;
      expect(GYM_PAIRS.find(({ type }) => type === gym.type)?.leaders).toContain(trainerType);
      expect(new Set(team.map(member => member.speciesId)).size).toBe(team.length);
      expect(describeOpposition(gym)).toContain("Double battle!");
      badges.add(gym.badgeNumber!);
    }
    expect(badges.size).toBe(DOUBLE_GYM_BADGES.length);
  });

  it("offer three optional pairs, one of them on the way to the double gym", () => {
    for (const seed of SEEDS) {
      const session = createInitialPokelockeSessionData(seed);
      const routes = getDuoRoutes(session);
      expect(routes, seed).toHaveLength(3);
      const gym = session.generatedPlan.nodes.find(endsInDoubleBattle)!;
      expect(routes.some(({ badges }) => badges === gym.badgeNumber! - 1)).toBe(true);
      for (const { id } of routes) {
        const node = goToEncounter(session, id);
        expect(session.badges).toBe(node.badges);
        expect(session.badges).toBeGreaterThanOrEqual(2);
        const { opponent, prize } = createBattleOffer(session, node, "duo");
        expect(opponent!.isPair).toBe(true);
        expect(Math.max(...opponent!.team.map(member => member.level))).toBeLessThan(node.levelCap);
        // The Ability Capsule is the one prize that is not held.
        expect(["heldItem", "special"]).toContain(getPokelockeItemDefinition(prize!.itemId)?.category);
      }
    }
  });
});

describe("Pokelocke double battles in the game", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function prepare(): PokelockeSessionData {
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    scene.pokelocke = createInitialPokelockeSessionData("arena");
    scene.newArena(BiomeId.GRASS);
    scene.startPokelockePrep();
    return scene.pokelocke;
  }

  it("start with two leaders who own every other Pokemon", () => {
    const session = prepare();
    const battles = getPokelockeBattleSequence(session.generatedPlan);
    session.progress.nextBattleIndex = battles.findIndex(({ step }) => step.opponent?.isPair);
    const battle = game.scene.newBattle();
    expect(battle.double).toBe(true);
    expect(battle.trainer?.isDouble()).toBe(true);
    const plan = getCurrentPokelockeBattle()!;
    expect([0, 1, 2, 3].map(index => createPlannedEnemy(plan, index).trainerSlot)).toEqual([
      TrainerSlot.TRAINER,
      TrainerSlot.TRAINER_PARTNER,
      TrainerSlot.TRAINER,
      TrainerSlot.TRAINER_PARTNER,
    ]);
    expect(game.scene.newBattle().double).toBe(false);
  });

  it("are offered on the road, but not to someone with a single Pokemon", async () => {
    const screen = { talk: vi.fn(), pick: vi.fn().mockResolvedValue(true), showOffer: vi.fn(), close: vi.fn() };
    vi.spyOn(EncounterScreen, "open").mockResolvedValue(screen as unknown as EncounterScreen);
    const { scene } = game;
    for (const isPair of [false, true]) {
      const session = prepare();
      const node = goToEncounter(session, getDuoRoutes(session)[0].id);
      scene.getPlayerParty().push(scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 30));
      await meetAtEndOf(session, node);
      const next = peekNextPokelockeBattle(session)!;
      expect(next.step.isOptional).toBe(true);
      expect(next.endsNode).toBe(true);
      expect(!!next.step.opponent!.isPair).toBe(isPair);
      const { stops, current } = getJourney(session);
      expect(stops[current]).toBe(isPair ? "duo" : "trainer");
      expect(getBattleFinds(session, next)).toEqual([next.step.prize]);
    }
  });

  async function startBossDouble(
    enemySpecies: SpeciesId,
    moves: MoveId[],
    players: [SpeciesId, SpeciesId],
  ): Promise<EnemyPokemon[]> {
    game.override
      .battleStyle("double")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .startingLevel(50)
      .enemyLevel(50)
      .enemySpecies(enemySpecies)
      .enemyMoveset(moves);
    await game.classicMode.startBattle(...players);
    const { scene } = game;
    scene.gameMode.isNuzlockeRoguelite = true;
    scene.pokelocke = createInitialPokelockeSessionData("boss");
    scene.pokelocke.progress.nextBattleIndex =
      getPokelockeBattleSequence(scene.pokelocke.generatedPlan).findIndex(({ step }) => step.opponent?.isPair) + 1;
    return scene.getEnemyField();
  }

  function command(enemy: EnemyPokemon, move: MoveId, target: BattlerIndex): void {
    game.scene.currentBattle.turnCommands[enemy.getBattlerIndex()] = {
      command: Command.FIGHT,
      move: { move, targets: [target], useMode: MoveUseMode.NORMAL },
    };
  }

  it("let the second boss leave alone what the first one knocks out", async () => {
    const [first, second] = await startBossDouble(
      SpeciesId.STARMIE,
      [MoveId.THUNDERBOLT],
      [SpeciesId.GYARADOS, SpeciesId.PELIPPER],
    );
    const choice = second.getNextMove().targets[0];
    command(first, MoveId.THUNDERBOLT, choice);
    expect(second.getNextMove().targets).toEqual([
      choice === BattlerIndex.PLAYER ? BattlerIndex.PLAYER_2 : BattlerIndex.PLAYER,
    ]);
  });

  it("never make a boss attack its partner, not even an immune one", async () => {
    const [first] = await startBossDouble(
      SpeciesId.GENGAR,
      [MoveId.BODY_SLAM, MoveId.LICK],
      [SpeciesId.SNORLAX, SpeciesId.CHANSEY],
    );
    const { targets } = first.getNextMove();
    expect(targets.every(target => target < BattlerIndex.ENEMY)).toBe(true);
  });

  it("keep a boss from wiping out its partner with a spread move", async () => {
    const [first] = await startBossDouble(
      SpeciesId.MAGNEZONE,
      [MoveId.EARTHQUAKE, MoveId.THUNDERBOLT],
      [SpeciesId.SNORLAX, SpeciesId.CHANSEY],
    );
    expect(first.getNextMove().move).toBe(MoveId.THUNDERBOLT);
  });

  it("let bosses switch only to a Pokemon of their own", async () => {
    const [first] = await startBossDouble(SpeciesId.CHARIZARD, [MoveId.SPLASH], [SpeciesId.GOLEM, SpeciesId.GOLEM]);
    const { scene } = game;
    for (const player of scene.getPlayerField()) {
      player.waveData.movesShown.add(MoveId.ROCK_SLIDE);
    }
    first.trainerSlot = TrainerSlot.TRAINER;
    game.override.enemySpecies(SpeciesId.FERROTHORN);
    const reserve = scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.FERROTHORN), 50, TrainerSlot.TRAINER_PARTNER);
    vi.spyOn(reserve, "getMoveset").mockReturnValue([new PokemonMove(MoveId.POWER_WHIP)]);
    scene.getEnemyParty().push(reserve);
    vi.spyOn(scene, "randBattleSeedInt").mockReturnValue(0);
    expect(pickSwitch(first)).toBeNull();
    reserve.trainerSlot = TrainerSlot.TRAINER;
    expect(pickSwitch(first)).toBe(2);
  });
});
