/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BattleScene } from "#app/battle-scene";
import { defaultStarterSpecies } from "#app/constants";
import { getGameMode } from "#app/game-mode";
import type { Phase } from "#app/phase";
import { allMoves } from "#data/data-lists";
import { getLevelTotalExp } from "#data/exp";
import { getTypeDamageMultiplier } from "#data/type";
import { BiomeId } from "#enums/biome-id";
import { Command } from "#enums/command";
import { GameModes } from "#enums/game-modes";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { SwitchType } from "#enums/switch-type";
import type { EnemyPokemon, PlayerPokemon, Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { PokemonMove } from "#moves/pokemon-move";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getPokelockeRouteItemReward } from "#pokelocke/content/route-item-rewards";
import { getFinalForm } from "#pokelocke/content/species-pools";
import { isHelpless } from "#pokelocke/encounters/first-pokemon";
import { isCounter } from "#pokelocke/encounters/gift-pokemon";
import { needsBreeder, offerPokemon } from "#pokelocke/encounters/helpers";
import {
  addPokelockeBagItem,
  equipPokelockeHeldItem,
  getPokelockeBagQuantity,
  removePokelockeBagItem,
  unequipPokelockeHeldItem,
} from "#pokelocke/items/bag";
import { getItemEvolution, getMissingEvolutionItems } from "#pokelocke/items/evolution-items";
import { syncPokelockeHeldItemModifiers, syncPokelockeHeldItemSlots } from "#pokelocke/items/held-item-bridge";
import { getPokelockeItemDefinition, TYPE_BOOSTER_ITEM_IDS } from "#pokelocke/items/item-catalog";
import { applyMedicine } from "#pokelocke/items/medicine";
import { getSpareMoves } from "#pokelocke/rules/move-pool";
import { createPlannedEnemy } from "#pokelocke/run/battle-setup";
import { pickBestMove, pickSwitch, rateMember } from "#pokelocke/run/boss-moves";
import { buryFaintedPokemon, depositPokemon, getPartyLimit, withdrawPokemon } from "#pokelocke/run/living-box";
import { getRouteChoices } from "#pokelocke/run/region";
import { recordPokelockeRouteCatch } from "#pokelocke/run/route-catch-ledger";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import {
  consumeNextPokelockeBattle,
  getDueEncounterNode,
  getNextChallenge,
  isTownDue,
  isWildStep,
  type PokelockeBattlePlan,
  peekNextPokelockeBattle,
  settlePokelockeBattle,
} from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { healParty } from "#pokelocke/town/pokemon-center";
import { buyPokelockeItem, getMartStock } from "#pokelocke/town/shop-inventory";
import { getTownShop } from "#pokelocke/town/town-shop";
import { isSoldOut, takeOffShelf } from "#pokelocke/town/town-stock";
import { unlockTownUpgradeForNode } from "#pokelocke/town/town-upgrades";
import { getArrivalBadges } from "#pokelocke/town/towns";
import type { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { PokemonData } from "#system/pokemon-data";
import type { PhaseString } from "#types/phase-types";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/**
 * Plays a whole run without anybody at the controls, to see how hard it is.
 * Every trainer battle is fought for real, by the AI of the gym leaders on both sides.
 * Everything in between follows simple rules. It takes the Pokemon that the professor and the breeder offer, but meets
 * nobody else on the road. It never uses battle powers, buys TMs, or holds Choice items. Wild Pokemon are not fought, but caught with a fixed chance.
 *
 * A regular run ends with the first loss, which shows how far one gets. With mercy, everybody who falls comes back,
 * which shows how hard each battle is for a team that is up to it.
 */

const MAX_TURNS = 150;
/** How long a phase may take before the battle counts as stuck. */
const PHASE_TIMEOUT = 20_000;
const MAX_MOVES = 4;
const CATCH_CHANCE = 80;
const LEGENDARY_CATCH_CHANCE = 60;
const BALLS_PER_CATCH = 3;

export interface FightResult {
  seed: string;
  waveIndex: number;
  node: string;
  kind: PokelockeNodeKind;
  step: string;
  trainerType: number;
  threatBand: string;
  badges: number;
  isDouble: boolean;
  isRival: boolean;
  outcome: "won" | "lost" | "stuck";
  /** What went wrong, for battles that got stuck. */
  problem?: string;
  turns: number;
  partySize: number;
  /** Average share of the HP that the party starts with. */
  health: number;
  fainted: number;
  /** Average level of the party minus the highest level on the other side. */
  levelGap: number;
  /** Everybody in the box besides the party. */
  boxSize: number;
  ms: number;
}

type AsBoss = (pokemon: Pokemon) => EnemyPokemon;
/** The AI only needs what all Pokemon have in common. */
const asBoss = (pokemon => pokemon) as AsBoss;

export class SimulatedRun {
  private readonly session: PokelockeSessionData;
  private readonly picker: SeededPicker;
  private switchedLastTurn = false;
  private finishBattle: ((outcome: FightResult["outcome"], problem?: string) => void) | null = null;
  private lastPhase = Date.now();
  /** What was on the field before the first battle. */
  private readonly scenery: ReadonlySet<Phaser.GameObjects.GameObject>;

  constructor(
    private readonly scene: BattleScene,
    private readonly seed: string,
    /** Whether the fallen come back after every battle, and the run goes on after a loss. */
    private readonly hasMercy: boolean,
  ) {
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    scene.setSeed(seed);
    scene.resetSeed();
    this.session = createInitialPokelockeSessionData(seed);
    this.picker = new SeededPicker(`${seed}-simulation`);
    scene.pokelocke = this.session;
    this.scenery = new Set(scene.field.getAll());
    scene.money = scene.gameMode.getStartingMoney();
    scene.moveAnimations = false;
    // As for somebody who plays for the first time
    scene.gameData.pokelocke.townUpgradeUnlocks = [];
    scene.gameData.saveAll = () => Promise.resolve(true);
    // Nobody is watching, and the mocked graphics cannot draw it.
    scene["updatePokelockeHud"] = () => {};
    scene.updateBiomeWaveText = () => {};
    // The interceptor of the test framework polls between phases, which takes most of the time of a battle.
    scene.phaseManager["startCurrentPhase"] = () => {
      this.lastPhase = Date.now();
      queueMicrotask(() => this.startPhase());
    };
  }

  private starterId!: SpeciesId;

  /** @param onFight - Called after every battle, so that nothing is lost if the simulation is cut short */
  public async play(onFight: (result: FightResult) => void, maxBattles = Number.POSITIVE_INFINITY): Promise<void> {
    const { scene, session } = this;
    scene.newArena(BiomeId.GRASS);
    await this.addStarter();
    scene.startPokelockePrep();

    for (let i = 0; i < maxBattles; i++) {
      const battle = peekNextPokelockeBattle(session);
      if (!battle) {
        return;
      }
      if (isTownDue(session)) {
        await this.visitTown(battle.node);
      } else {
        this.useMedicine();
      }
      if (battle.node.kind === PokelockeNodeKind.ROUTE) {
        battle.node.selectedBiome ??= this.picker.pick(getRouteChoices(session));
      }
      scene.newArena(battle.node.selectedBiome ?? battle.node.biome ?? scene.arena.biomeId);

      if (isWildStep(battle)) {
        await this.catchWild();
      } else {
        const result = await this.fight(battle);
        onFight(result);
        if (result.outcome !== "won" && !this.hasMercy) {
          return;
        }
      }
      this.settle();
      await this.meetHelpers();
    }
  }

  private get party(): PlayerPokemon[] {
    return this.scene.getPlayerParty();
  }

  private async addStarter(): Promise<void> {
    const speciesId = this.picker.pick(defaultStarterSpecies);
    this.starterId = speciesId;
    this.session.caughtFamilies.push(speciesId);
    const starter = this.scene.addPlayerPokemon(getPokemonSpecies(speciesId), this.scene.gameMode.getStartingLevel());
    const moves = [...new Set(starter.getLevelMoves(1, true).map(([, moveId]) => moveId))].slice(-MAX_MOVES);
    starter.moveset = moves.map(moveId => new PokemonMove(moveId));
    this.party.push(starter);
    await starter.loadAssets(false);
    if (isHelpless(speciesId)) {
      await this.takeGift(false);
    }
  }

  //#region Between battles

  /** The professor and the breeder each give away a Pokemon, under the same conditions as in the game. */
  private async meetHelpers(): Promise<void> {
    const { session } = this;
    const node = getDueEncounterNode(session);
    if (!node) {
      return;
    }
    if (needsBreeder(session)) {
      session.progress.metBreeder = true;
      await this.takeGift(true);
    } else if (node.encounter === "professor" && !isHelpless(this.starterId)) {
      await this.takeGift(false);
    }
  }

  /** The game makes the offer, and gets an answer without a screen: whoever is best against the next gym. */
  private async takeGift(isEvolved: boolean): Promise<void> {
    const { type, levelCap } = getNextChallenge(this.session)!;
    const rate = (speciesId: SpeciesId) =>
      (isCounter(speciesId, type!, levelCap) ? 1000 : 0) + getFinalForm(speciesId).baseTotal;
    const screen = {
      talk: async () => {},
      syncTeam: () => {},
      pick: async (_: string, options: { value: SpeciesId }[]) =>
        options.map(({ value }) => value).reduce((best, id) => (rate(id) > rate(best) ? id : best)),
    };
    await offerPokemon(this.session, screen as unknown as EncounterScreen, "", isEvolved);
  }

  private async catchWild(): Promise<void> {
    const { scene, session } = this;
    const battle = consumeNextPokelockeBattle(session)!;
    const isLegendary = battle.node.kind === PokelockeNodeKind.LEGENDARY;
    const ball = ["ultra-ball", "great-ball", "poke-ball"].find(id =>
      getMartStock(getArrivalBadges(session)).includes(id),
    )!;
    scene.money = Math.max(0, scene.money - BALLS_PER_CATCH * getPokelockeItemDefinition(ball)!.price);
    if (this.picker.nextInt(100) >= (isLegendary ? LEGENDARY_CATCH_CHANCE : CATCH_CHANCE)) {
      return;
    }
    const wild = createPlannedEnemy(battle, 0);
    recordPokelockeRouteCatch(session, wild.species.getRootSpeciesId(true), wild.species.speciesId);
    if (this.party.length < getPartyLimit(session)) {
      const pokemon = wild.addToParty(PokeballType.POKEBALL)!;
      pokemon.setVisible(false);
      await pokemon.loadAssets(false);
    } else {
      const boxed = new PokemonData(wild);
      boxed.player = true;
      session.livingBox.push(boxed);
    }
    wild.destroy();
  }

  private settle(): void {
    const { scene, session } = this;
    const battle = settlePokelockeBattle(session)!;
    const { node, step, endsNode } = battle;
    syncPokelockeHeldItemSlots(scene);
    buryFaintedPokemon(session);
    if (isWildStep(battle)) {
      const reward = node.itemRewardId
        ? getPokelockeRouteItemReward(node.itemRewardId, node.badges ?? 0, session.runSeed)
        : null;
      if (reward && !session.progress.claimedRouteItemRewardIds.includes(reward.id)) {
        session.progress.claimedRouteItemRewardIds.push(reward.id);
        addPokelockeBagItem(session, reward.itemId, reward.quantity);
      }
    }
    for (const { itemId, quantity } of getBattleFinds(session, battle, getMissingEvolutionItems(session))) {
      addPokelockeBagItem(session, itemId, quantity);
    }
    if (step.healAfter || step.healer !== undefined) {
      healParty();
    }
    if (endsNode) {
      unlockTownUpgradeForNode(scene.gameData.pokelocke, node.id);
    }
  }

  private async visitTown(node: PokelockeNodePlan): Promise<void> {
    const { scene, session, party } = this;
    session.currentLevelCap = Math.max(session.currentLevelCap, node.levelCap);
    for (const { pokemonId } of [...session.heldItemSlots]) {
      unequipPokelockeHeldItem(session, pokemonId);
    }
    // Everybody comes along for now. Training is free, so it does not matter who gets it.
    while (session.livingBox.length > 0) {
      await withdrawPokemon(session, 0);
    }
    await this.shop();
    for (const pokemon of party) {
      if (pokemon.level < session.currentLevelCap) {
        pokemon.level = session.currentLevelCap;
        pokemon.exp = getLevelTotalExp(pokemon.level, pokemon.species.growthRate);
        pokemon.calculateStats();
      }
      await this.evolve(pokemon);
      this.pickMoves(pokemon);
    }
    healParty();

    const { type } = node;
    const ranked = [...party].sort((a, b) => getTeamValue(b, type) - getTeamValue(a, type));
    for (const pokemon of ranked.slice(getPartyLimit(session))) {
      depositPokemon(session, pokemon);
    }
    // Whoever is best goes first.
    party.sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b));
    this.giveHeldItems();
    session.progress.visitedTownNodeIds.push(node.id);
    scene.updateModifiers(true);
  }

  private async shop(): Promise<void> {
    const { scene, session } = this;
    const badges = getArrivalBadges(session);
    const buy = (stock: readonly string[], itemId: string) => {
      if (isSoldOut(session, itemId)) {
        return false;
      }
      const result = buyPokelockeItem(session, scene.money, stock, itemId);
      if (result.success) {
        scene.money = result.newMoney;
        takeOffShelf(session, itemId);
      }
      return result.success;
    };

    const shop = getTownShop(session, scene.gameData.pokelocke, getMissingEvolutionItems(session));
    for (const itemId of shop.evolutionItems) {
      buy(shop.evolutionItems, itemId);
    }
    const mart = getMartStock(badges);
    const potion = badges >= 4 ? "hyper-potion" : badges >= 1 ? "super-potion" : "potion";
    while (getPokelockeBagQuantity(session, potion) < 5 && buy(mart, potion)) {
      // Keeps buying until there are enough
    }
    while (getPokelockeBagQuantity(session, "full-heal") < 2 && buy(mart, "full-heal")) {
      // Likewise
    }
    const owned = session.bag.filter(({ itemId }) => getItemValue(itemId) > 0).reduce((sum, e) => sum + e.quantity, 0);
    const wanted = [...shop.heldItems, ...mart]
      .filter(itemId => getItemValue(itemId) > 0)
      .sort((a, b) => getItemValue(b) - getItemValue(a));
    let missing = 6 - owned;
    for (const itemId of new Set(wanted)) {
      if (missing > 0 && buy(wanted, itemId)) {
        missing--;
      }
    }
  }

  private async evolve(pokemon: PlayerPokemon): Promise<void> {
    for (let stage = 0; stage < 2; stage++) {
      let evolution = pokemon.getEvolution();
      if (!evolution) {
        const item = this.session.bag.find(({ itemId }) => getItemEvolution(pokemon, itemId));
        if (!item) {
          return;
        }
        evolution = getItemEvolution(pokemon, item.itemId);
        removePokelockeBagItem(this.session, item.itemId, 1);
      }
      await pokemon.evolve(evolution, pokemon.getSpeciesForm());
    }
  }

  /** The best attacks for as many targets as possible, and at most one status move. */
  private pickMoves(pokemon: PlayerPokemon): void {
    const known = new Map(pokemon.moveset.map(move => [move.moveId, move]));
    const options = [...known.keys(), ...getSpareMoves(pokemon)].map(moveId => allMoves[moveId]);
    const attacks = options.filter(move => getAttackPower(pokemon, move) > 0);
    const picks: Move[] = [];
    const status = attacks.length >= 3 ? STATUS_MOVES.find(id => options.some(move => move.id === id)) : undefined;
    while (picks.length < MAX_MOVES - (status ? 1 : 0)) {
      const rest = attacks.filter(move => !picks.includes(move));
      if (rest.length === 0) {
        break;
      }
      const getGain = (move: Move) => getCoverage(pokemon, [...picks, move]);
      picks.push(rest.reduce((a, b) => (getGain(b) > getGain(a) ? b : a)));
    }
    const moveIds = [...picks.map(move => move.id), ...(status ? [status] : [])];
    // Better than an empty slot
    for (const { id } of options) {
      if (moveIds.length < Math.min(MAX_MOVES, options.length) && !moveIds.includes(id)) {
        moveIds.push(id);
      }
    }
    pokemon.moveset = moveIds.map(moveId => known.get(moveId) ?? new PokemonMove(moveId));
  }

  private giveHeldItems(): void {
    const { session, party } = this;
    for (const pokemon of party) {
      const best = session.bag
        .map(({ itemId }) => ({ itemId, value: getItemValue(itemId, pokemon) }))
        .filter(({ value }) => value > 0)
        .sort((a, b) => b.value - a.value)[0];
      if (best) {
        equipPokelockeHeldItem(session, pokemon.id, best.itemId);
      }
    }
    syncPokelockeHeldItemModifiers(this.scene);
  }

  private useMedicine(): void {
    const { session, party } = this;
    for (const pokemon of party) {
      if (pokemon.status) {
        for (const itemId of ["antidote", "paralyze-heal", "awakening", "burn-heal", "ice-heal", "full-heal"]) {
          applyMedicine(session, itemId, pokemon);
        }
      }
      for (const itemId of ["potion", "super-potion", "hyper-potion", "max-potion", "full-restore"]) {
        while (pokemon.getHpRatio() < 0.6 && applyMedicine(session, itemId, pokemon)) {
          // Drinks until it is well
        }
      }
      if (pokemon.moveset.some(move => move.getPpRatio() < 0.25)) {
        applyMedicine(session, "elixir", pokemon);
      }
    }
    // Whoever is in the best shape goes first.
    party.sort((a, b) => Math.round(4 * b.getHpRatio()) - Math.round(4 * a.getHpRatio()));
  }

  //#endregion
  //#region Battles

  private async fight(battle: PokelockeBattlePlan): Promise<FightResult> {
    const { scene, session, party } = this;
    const { node, step, waveIndex } = battle;
    const before = {
      party: party.map(pokemon => new PokemonData(pokemon)),
      bag: session.bag.map(entry => ({ ...entry })),
      heldItemSlots: session.heldItemSlots.map(slot => ({ ...slot })),
      deathBox: [...session.deathBox],
    };
    const levels = party.map(pokemon => pokemon.level);
    const result: FightResult = {
      seed: this.seed,
      waveIndex,
      node: node.id,
      kind: node.kind,
      step: step.id,
      trainerType: step.opponent!.trainerType,
      threatBand: step.opponent!.threatBand,
      badges: session.badges,
      isDouble: !!step.opponent!.isPair,
      isRival: !!step.isRival,
      outcome: "stuck",
      turns: 0,
      partySize: party.length,
      health: party.reduce((total, pokemon) => total + pokemon.getHpRatio(true), 0) / party.length,
      fainted: 0,
      levelGap: levels.reduce((a, b) => a + b, 0) / levels.length - Math.max(...step.opponent!.team.map(m => m.level)),
      boxSize: session.livingBox.length,
      ms: Date.now(),
    };

    // As after loading a save: nobody is on the field yet, and the arena is new.
    scene.phaseManager.clearAllPhases();
    scene.pokelockeStaged = false;
    this.switchedLastTurn = false;
    for (const pokemon of party) {
      pokemon.resetBattleAndWaveData();
      pokemon.resetSummonData();
    }
    scene.resetSeed(waveIndex);
    scene.newBattle();
    scene.pokelockeStaged = true;

    const ending = new Promise<Pick<FightResult, "outcome" | "problem">>(resolve => {
      this.finishBattle = (outcome, problem) => {
        this.finishBattle = null;
        resolve(problem ? { outcome, problem } : { outcome });
      };
    });
    const watchdog = setInterval(() => {
      if (Date.now() - this.lastPhase > PHASE_TIMEOUT) {
        this.finishBattle?.("stuck", scene.phaseManager.getCurrentPhase().phaseName);
      }
    }, 1000);
    scene.phaseManager.pushNew("EncounterPhase");
    scene.phaseManager.shiftPhase();
    Object.assign(result, await ending);
    clearInterval(watchdog);

    result.turns = scene.currentBattle.turn;
    result.fainted = party.filter(pokemon => pokemon.isFainted()).length;
    result.ms = Date.now() - result.ms;

    scene.phaseManager.clearAllPhases();
    for (const pokemon of [...party]) {
      if (pokemon.isOnField()) {
        pokemon.leaveField(true, true, false);
      }
    }
    // Sprites are never really destroyed here, and would slow everything down.
    for (const sprite of [...scene.field.getAll()]) {
      if (!this.scenery.has(sprite)) {
        scene.field.remove(sprite);
      }
    }
    if (this.hasMercy) {
      const isOver = result.outcome !== "won";
      for (const [index, pokemon] of [...party].entries()) {
        const data = before.party.find(({ id }) => id === pokemon.id);
        if (data && (isOver || pokemon.isFainted())) {
          party[index] = data.toPokemon() as PlayerPokemon;
          party[index].setVisible(false);
          await party[index].loadAssets(false);
          pokemon.destroy();
        }
      }
      session.deathBox = before.deathBox;
      if (isOver) {
        session.bag = before.bag;
        session.heldItemSlots = before.heldItemSlots;
        syncPokelockeHeldItemModifiers(scene);
      }
    }
    for (const pokemon of party) {
      if (!pokemon.isFainted()) {
        await this.evolve(pokemon);
        this.pickMoves(pokemon);
      }
    }
    return result;
  }

  /** Start the next phase, or do the player's part. */
  private startPhase(): void {
    if (!this.finishBattle) {
      return;
    }
    const phase = this.scene.phaseManager.getCurrentPhase();
    try {
      const reaction = this.react(phase);
      if (reaction === "start") {
        phase.start();
      } else if (reaction === "end") {
        phase.end();
      }
    } catch (error) {
      const { message, stack } = error as Error;
      this.finishBattle?.("stuck", `${phase.phaseName}: ${message} ${stack?.split("\n")[1]?.trim()}`);
    }
  }

  /** @returns Whether to let a phase run, to end it because it has been dealt with, or neither */
  private react(phase: Phase): "start" | "end" | "wait" {
    const { currentBattle, phaseManager } = this.scene;
    if (phase.is("NewBattlePhase")) {
      this.finishBattle?.("won");
      return "wait";
    }
    if (phase.is("GameOverPhase")) {
      this.finishBattle?.("lost");
      return "wait";
    }
    if (phase.is("CommandPhase")) {
      if (currentBattle.turn > MAX_TURNS) {
        this.finishBattle?.("stuck", "too many turns");
        return "wait";
      }
      return this.command(phase) ? "end" : "start";
    }
    if (phase.is("SwitchPhase")) {
      this.replace(phase);
      return "end";
    }
    if (phase.is("TrainerVictoryPhase")) {
      phaseManager.unshiftNew("MoneyRewardPhase", currentBattle.trainer!.config.moneyMultiplier);
      return "end";
    }
    if (phase.is("ExpPhase") || phase.is("ShowPartyExpBarPhase")) {
      const pokemon = phase.getPokemon() as PlayerPokemon;
      const { level } = pokemon;
      pokemon.addExp(phase["expValue"]);
      if (pokemon.level > level) {
        pokemon.calculateStats();
      }
      return "end";
    }
    return SKIPPED_PHASES.includes(phase.phaseName) ? "end" : "start";
  }

  /** @returns Whether a command was given. If not, the game has to deal with it */
  private command(phase: Phase): boolean {
    const { scene } = this;
    const commandPhase = phase as unknown as {
      fieldIndex: number;
      handleFieldIndexLogic(): void;
      checkCommander(): void;
      clearUnusableMoves(): void;
    };
    if (commandPhase.fieldIndex) {
      commandPhase.handleFieldIndexLogic();
    }
    commandPhase.checkCommander();
    const { fieldIndex } = commandPhase;
    const { currentBattle } = scene;
    if (currentBattle.turnCommands[fieldIndex]?.skip) {
      return true;
    }
    commandPhase.clearUnusableMoves();
    const pokemon = scene.getPlayerField()[fieldIndex];
    if (pokemon.getMoveQueue().length > 0) {
      // Something like Outrage or Solar Beam, which leaves no choice
      return false;
    }

    const isTaken = (slot: number) => {
      const partner = currentBattle.turnCommands[fieldIndex - 1];
      return partner?.command === Command.POKEMON && partner.cursor === slot;
    };
    const slot = this.switchedLastTurn || pokemon.isTrapped() ? null : this.asBoss(() => pickSwitch(asBoss(pokemon)));
    this.switchedLastTurn = slot !== null && !isTaken(slot);
    if (this.switchedLastTurn) {
      currentBattle.turnCommands[fieldIndex] = { command: Command.POKEMON, cursor: slot!, args: [false] };
      return true;
    }
    const usable = pokemon.getMoveset().filter(move => move.isUsable(pokemon, false, true)[0]);
    const move =
      usable.length > 0
        ? this.asBoss(() => pickBestMove(asBoss(pokemon), usable))
        : {
            move: MoveId.STRUGGLE,
            targets: [pokemon.getOpponents()[0].getBattlerIndex()],
            useMode: MoveUseMode.IGNORE_PP,
          };
    currentBattle.turnCommands[fieldIndex] = {
      command: Command.FIGHT,
      cursor: pokemon.getMoveset().findIndex(({ moveId }) => moveId === move.move),
      move,
    };
    return true;
  }

  /** Send in whoever does best against what is out there. */
  private replace(phase: unknown): void {
    const { scene, party } = this;
    const { switchType, fieldIndex, doReturn, isModal } = phase as {
      switchType: SwitchType;
      fieldIndex: number;
      doReturn: boolean;
      isModal: boolean;
    };
    const count = scene.currentBattle.getBattlerCount();
    const bench = party.filter(
      (pokemon, index) => index >= count && !pokemon.isOnField() && pokemon.isAllowedInBattle(),
    );
    if (bench.length === 0 || !isModal || (!doReturn && !party[fieldIndex].isFainted())) {
      return;
    }
    const opponents = scene.getEnemyField(true);
    const rate = (pokemon: Pokemon) =>
      opponents.length > 0 ? this.asBoss(() => rateMember(asBoss(pokemon), opponents)) : pokemon.hp;
    const best = bench
      .map(pokemon => ({ pokemon, value: rate(pokemon) }))
      .reduce((a, b) => (b.value > a.value ? b : a));
    scene.phaseManager.unshiftNew("SwitchSummonPhase", switchType, fieldIndex, party.indexOf(best.pokemon), doReturn);
  }

  /** Decide something like a balanced and careful gym leader, whoever is on the other side. */
  private asBoss<T>(decide: () => T): T {
    const battle = this.scene.pokelocke!.progress.nextBattleIndex - 1;
    const plan = this.session.generatedPlan.nodes.flatMap(node => node.steps)[battle].opponent!;
    const { playstyle, typeHint } = plan;
    plan.playstyle = "balanced";
    plan.typeHint = PokemonType.ROCK;
    try {
      return decide();
    } finally {
      Object.assign(plan, { playstyle, typeHint });
    }
  }

  //#endregion
}

const SKIPPED_PHASES: readonly PhaseString[] = [
  "MessagePhase",
  "CheckSwitchPhase",
  "LevelUpPhase",
  "LearnMovePhase",
  "HidePartyExpBarPhase",
  "ShinySparklePhase",
  "CommonAnimPhase",
];

/** In order of preference. */
const STATUS_MOVES: readonly MoveId[] = [
  MoveId.SPORE,
  MoveId.RECOVER,
  MoveId.ROOST,
  MoveId.SOFT_BOILED,
  MoveId.SLACK_OFF,
  MoveId.SYNTHESIS,
  MoveId.MOONLIGHT,
  MoveId.MORNING_SUN,
  MoveId.SWORDS_DANCE,
  MoveId.DRAGON_DANCE,
  MoveId.NASTY_PLOT,
  MoveId.CALM_MIND,
  MoveId.QUIVER_DANCE,
  MoveId.WILL_O_WISP,
  MoveId.THUNDER_WAVE,
  MoveId.TOXIC,
  MoveId.SLEEP_POWDER,
  MoveId.HYPNOSIS,
  MoveId.LEECH_SEED,
  MoveId.STUN_SPORE,
];

/** Moves that need a plan, or are gone after one use. */
const TRICKY_MOVES: readonly MoveId[] = [
  MoveId.DREAM_EATER,
  MoveId.FOCUS_PUNCH,
  MoveId.LAST_RESORT,
  MoveId.FAKE_OUT,
  MoveId.FIRST_IMPRESSION,
  MoveId.SNORE,
  MoveId.BELCH,
  MoveId.FUTURE_SIGHT,
  MoveId.DOOM_DESIRE,
  MoveId.SYNCHRONOISE,
  MoveId.SPIT_UP,
  MoveId.STEEL_ROLLER,
];

/** The power of a move in the hands of a Pokemon, before type matchups. */
function getAttackPower(pokemon: Pokemon, move: Move): number {
  if (
    move.category === MoveCategory.STATUS
    || TRICKY_MOVES.includes(move.id)
    || move.hasAttr("SacrificialAttr")
    || move.hasAttr("OneHitKOAttr")
  ) {
    return 0;
  }
  // Moves without a power of their own, such as Seismic Toss or Low Kick, are decent.
  let power = move.power > 0 ? move.power : 50;
  power *= move.accuracy > 0 ? move.accuracy / 100 : 1;
  power *= move.hasAttr("MultiHitAttr") ? 3 : 1;
  power *= move.isChargingMove() || move.hasAttr("RechargeAttr") ? 0.5 : 1;
  power *= pokemon.isOfType(move.type) ? 1.5 : 1;
  const isPhysical = move.category === MoveCategory.PHYSICAL;
  const own = pokemon.getStat(isPhysical ? Stat.ATK : Stat.SPATK, false);
  const other = pokemon.getStat(isPhysical ? Stat.SPATK : Stat.ATK, false);
  return power * Math.min(1, own / other);
}

const TYPES = Object.values(PokemonType).filter(
  (type): type is PokemonType => typeof type === "number" && type >= PokemonType.NORMAL && type <= PokemonType.FAIRY,
);

/** How hard a set of moves hits on average, whatever type comes up. */
function getCoverage(pokemon: Pokemon, moves: readonly Move[]): number {
  return TYPES.reduce(
    (total, type) =>
      total + Math.max(...moves.map(move => getAttackPower(pokemon, move) * getTypeDamageMultiplier(move.type, type))),
    0,
  );
}

/** How good a Pokemon is to have on the team, with an eye on the type that the next challenge is about. */
function getTeamValue(pokemon: PlayerPokemon, type: PokemonType | undefined): number {
  const value = pokemon.getSpeciesForm().baseTotal;
  if (type === undefined) {
    return value;
  }
  const attacks = pokemon.moveset.map(({ moveId }) => allMoves[moveId]);
  const offense = Math.max(
    0.25,
    ...attacks.map(move => (getAttackPower(pokemon, move) > 0 ? getTypeDamageMultiplier(move.type, type) : 0)),
  );
  const defense = pokemon.getTypes(true).reduce((total, own) => total * getTypeDamageMultiplier(type, own), 1);
  return value + 60 * Math.log2(offense) - 60 * Math.log2(Math.max(0.25, defense));
}

const ITEM_VALUES: Readonly<Record<string, number>> = {
  leftovers: 10,
  "life-orb": 9,
  "expert-belt": 8,
  "focus-sash": 8,
  "shell-bell": 7,
  "muscle-band": 6,
  "wise-glasses": 6,
  "rocky-helmet": 6,
  "scope-lens": 5,
  "quick-claw": 5,
  "sitrus-berry": 4,
  "wide-lens": 3,
  "lum-berry": 3,
  "focus-band": 3,
};

/** How good an item is to hold, for anybody or for a certain Pokemon. */
function getItemValue(itemId: string, pokemon?: Pokemon): number {
  const attacks = pokemon?.getMoveset().map(move => move.getMove()) ?? [];
  const boosted = TYPE_BOOSTER_ITEM_IDS.indexOf(itemId);
  if (boosted >= 0) {
    // The boosters are listed in the order of the type enum.
    if (!pokemon) {
      return 2;
    }
    return attacks.some(move => move.type === boosted && pokemon.isOfType(boosted)) ? 7 : 0;
  }
  const isUseless =
    pokemon
    && ((itemId === "muscle-band" && !attacks.some(move => move.category === MoveCategory.PHYSICAL))
      || (itemId === "wise-glasses" && !attacks.some(move => move.category === MoveCategory.SPECIAL)));
  return isUseless ? 0 : (ITEM_VALUES[itemId] ?? 0);
}
