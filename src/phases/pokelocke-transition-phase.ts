import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { BattleType } from "#enums/battle-type";
import type { BiomeId } from "#enums/biome-id";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getPokelockeRouteItemReward } from "#pokelocke/content/route-item-rewards";
import { addFind, isLootDue } from "#pokelocke/coop/loot";
import { getBattleOrder, isCoop } from "#pokelocke/coop/owners";
import { closePartnerTown, openPartnerKit, waitForPartner } from "#pokelocke/coop/partner-town";
import { shareLoot } from "#pokelocke/coop/share-loot";
import { noteCoopWin } from "#pokelocke/coop/spoils";
import { getParting, meetAmbush } from "#pokelocke/encounters/ambush";
import { meetChampion } from "#pokelocke/encounters/champion";
import { settleFavor } from "#pokelocke/encounters/favors";
import { meetHealer } from "#pokelocke/encounters/helpers";
import { getRivalParting, meetRival } from "#pokelocke/encounters/rival";
import { meetAtEndOf } from "#pokelocke/encounters/road-encounter";
import { addPokelockeBagItem, asPartner } from "#pokelocke/items/bag";
import { getMissingEvolutionItems } from "#pokelocke/items/evolution-items";
import { syncPokelockeHeldItemSlots } from "#pokelocke/items/held-item-bridge";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { isPractice } from "#pokelocke/practice";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { endBattleForms } from "#pokelocke/rules/battle-forms";
import { BATTLE_POWERS, grantBattlePowers } from "#pokelocke/rules/battle-powers";
import { getMissingPowerItems, grantPowerItems } from "#pokelocke/rules/power-gifts";
import { recordCatches, recordClearedNode } from "#pokelocke/rules/unlocks";
import { buryFaintedPokemon } from "#pokelocke/run/living-box";
import { endsInDoubleBattle, PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import {
  getDueEncounterNode,
  isPokelockeRunComplete,
  isTownDue,
  isWildStep,
  type PokelockeBattlePlan,
  peekNextPokelockeBattle,
  settlePokelockeBattle,
} from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { presentPowerGift } from "#pokelocke/town/bag-visit";
import { TOWN_UPGRADES, unlockTownUpgradeForNode } from "#pokelocke/town/town-upgrades";
import { FieldKitScreen } from "#pokelocke/ui/field-kit-screen";
import { getTypeName, say } from "#pokelocke/ui/menu";
import { RouteScreen } from "#pokelocke/ui/route-screen";
import { announceUnlocks } from "#pokelocke/ui/unlocks";

function describeBattle({ node, step }: PokelockeBattlePlan): string {
  if (step.duel) {
    return step.duel === "own" ? "Your own battle" : "Your friend's own battle";
  }
  if (step.isOptional) {
    return step.opponent?.isPair ? "Double battle" : "Battle";
  }
  return node.label;
}

/**
 * Runs between Pokelocke battles: settles the last one, then leads the player
 * through town, route choice or gym entry until the next battle can start.
 */
export class PokelockeTransitionPhase extends Phase {
  public readonly phaseName = "PokelockeTransitionPhase";

  public override start(): void {
    super.start();
    void this.run();
  }

  private async run(): Promise<void> {
    const session = globalScene.pokelocke;
    if (!session) {
      throw new Error("Cannot run a Pokelocke transition without Pokelocke session data.");
    }
    const { phaseManager } = globalScene;

    const settled = settlePokelockeBattle(session);
    if (settled) {
      await this.settle(session, settled);
      if (settled.step.healer !== undefined) {
        await meetHealer(session, settled.node, settled.step);
      }
      if (settled.step.healAfter) {
        await say("The way ahead is quiet. Your party takes a moment to recover.");
        phaseManager.unshiftNew("PartyHealPhase", true);
        phaseManager.unshiftNew("PokelockeTransitionPhase");
        return this.end();
      }
    }

    if (isPokelockeRunComplete(session)) {
      await this.celebrate(session);
      globalScene.currentBattle.battleType = BattleType.CLEAR;
      phaseManager.unshiftNew("GameOverPhase", true);
      return this.end();
    }

    const lastNode = getDueEncounterNode(session);
    if (lastNode && (await meetAtEndOf(session, lastNode)) === "left") {
      phaseManager.unshiftNew("PokelockeTransitionPhase");
      return this.end();
    }

    if (isLootDue(session)) {
      await shareLoot(session);
    }

    if (isTownDue(session)) {
      await settleFavor(session);
      this.recallParty();
      phaseManager.unshiftNew("PokelockeTownPhase", "arrive");
      phaseManager.unshiftNew("PokelockeTransitionPhase");
      return this.end();
    }

    if (isCoop(session)) {
      const order = getBattleOrder(session, peekNextPokelockeBattle(session)?.step.duel);
      const party = globalScene.getPlayerParty();
      if (order.some((pokemon, index) => pokemon !== party[index])) {
        if (party.some(pokemon => pokemon.isOnField())) {
          // Nobody can change places while they are out there.
          this.recallParty();
          phaseManager.unshiftNew("PokelockeTransitionPhase");
          return this.end();
        }
        party.splice(0, party.length, ...order);
      }
    }

    const next = peekNextPokelockeBattle(session)!;
    const startsNode = next.step === next.node.steps[0];
    const isFirstBattle = next.node.kind === PokelockeNodeKind.RIVAL;
    if (!(startsNode && next.node.townBefore) && !isFirstBattle) {
      // Items cannot be used in battle, so this is the chance to patch up when there is no town in between.
      const kit = new FieldKitScreen(session, `Next: ${describeBattle(next)}`);
      openPartnerKit(session);
      await kit.ask();
      kit.close();
      await waitForPartner();
      closePartnerTown();
    }
    if (startsNode) {
      await this.enterNode(session, next.node);
    }
    if (next.step.isAmbush) {
      await meetAmbush(session, next.step);
    }
    if (next.step.isRival) {
      await meetRival(next);
    }

    await getPvpHost()?.finishWork();
    phaseManager.pushNew("NewBattlePhase", true);
    this.end();
  }

  /** Apply everything the last battle earned or cost. */
  private async settle(session: PokelockeSessionData, battle: PokelockeBattlePlan): Promise<void> {
    await endBattleForms(globalScene.getPlayerParty());
    globalScene.arena.playerTerasUsed = 0;
    for (const itemId of syncPokelockeHeldItemSlots(globalScene)) {
      await say(`The held ${getPokelockeItemLabel(itemId)} was used up.`);
    }

    for (const name of buryFaintedPokemon(session)) {
      await say(`${name} was laid to rest in the death box.`);
    }

    if (isWildStep(battle)) {
      await this.claimRouteItem(session, battle.node);
    }
    if (battle.step.isAmbush) {
      await say(getParting(session));
    }
    if (battle.step.isRival) {
      await say(getRivalParting(battle));
    }
    for (const find of getBattleFinds(
      session,
      battle,
      getMissingEvolutionItems(session),
      getMissingPowerItems(session),
    )) {
      const { duel } = battle.step;
      if (duel) {
        // Whoever fought alone keeps the prize.
        addPokelockeBagItem(duel === "partner" ? asPartner(session) : session, find.itemId, find.quantity);
      } else {
        addFind(session, find.itemId, find.quantity);
      }
      const label = getPokelockeItemLabel(find.itemId);
      globalScene.playSound("item_fanfare");
      await say(`Prize for winning: ${label}${find.quantity > 1 ? ` x${find.quantity}` : ""}!`);
    }

    const system = globalScene.gameData.pokelocke;
    if (!isPractice()) {
      await announceUnlocks(recordCatches(system, session));
    }
    if (!battle.endsNode) {
      return;
    }
    if (battle.node.badgeNumber) {
      await say(`Badge ${battle.node.badgeNumber} of 8 earned!`);
    } else if (battle.node.kind === PokelockeNodeKind.EVIL_TEAM) {
      await say(`${session.generatedPlan.evilTeamName} has been driven out!`);
    }
    await this.givePowers(session);

    if (isPractice()) {
      return;
    }

    const upgrade = unlockTownUpgradeForNode(system, battle.node.id);
    if (upgrade) {
      // Forgotten moves come back right away. What a shop sells stays the same until the next town.
      const start = upgrade === "move-relearner" ? "New in town" : "New from the next town on";
      await say(`${start}, for this run and every run after: ${TOWN_UPGRADES[upgrade].label}!`);
    }
    const team = globalScene.getPlayerParty().map(pokemon => pokemon.species.speciesId);
    if (battle.node.kind === PokelockeNodeKind.CHAMPION) {
      noteCoopWin(session, team);
      getPvpHost()?.tick();
    }
    await announceUnlocks(recordClearedNode(system, session, battle, team));
  }

  private async givePowers(session: PokelockeSessionData): Promise<void> {
    const team = [
      ...globalScene.getPlayerParty().map(pokemon => pokemon.species.speciesId),
      ...session.livingBox.map(({ species }) => species),
    ];
    for (const power of grantBattlePowers(session, team)) {
      globalScene.playSound("item_fanfare");
      await say(`You received a special power: the ${BATTLE_POWERS[power].label}!$Its button is next to Fight.`);
    }
    for (const gift of grantPowerItems(session)) {
      await presentPowerGift(session, gift);
    }
  }

  private async claimRouteItem(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<void> {
    const { claimedRouteItemRewardIds } = session.progress;
    const reward = node.itemRewardId
      ? getPokelockeRouteItemReward(node.itemRewardId, node.badges ?? 0, session.runSeed)
      : null;
    if (!reward || claimedRouteItemRewardIds.includes(reward.id)) {
      return;
    }
    claimedRouteItemRewardIds.push(reward.id);
    addFind(session, reward.itemId, reward.quantity);
    await say(`Found ${reward.label} on the route.`);
  }

  private async celebrate(session: PokelockeSessionData): Promise<void> {
    const team = globalScene
      .getPlayerParty()
      .map(pokemon => pokemon.getNameToRender())
      .join(", ");
    await say(`You are the new Champion!$Hall of Fame: ${team}.`);
    const fallen = session.deathBox.length;
    await say(fallen === 0 ? "Not a single Pokemon was lost along the way." : `${fallen} Pokemon fell along the way.`);
  }

  private async enterNode(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<void> {
    if (node.kind === PokelockeNodeKind.ROUTE) {
      node.selectedBiome ??= await this.chooseBiome(session, node);
      this.travelTo(node.selectedBiome);
      return;
    }

    if (node.kind === PokelockeNodeKind.CHAMPION) {
      await say("Only the Champion remains.");
      await meetChampion(session, node);
    } else if (node.kind === PokelockeNodeKind.LEGENDARY) {
      await say(
        "Something stirs in a chamber behind the hideout...$A legendary Pokemon! You have one chance to catch it.",
      );
    } else if (node.kind !== PokelockeNodeKind.RIVAL) {
      const type = node.type === undefined ? "" : ` (${getTypeName(node.type)})`;
      await say(`${node.label}${type}: there is no turning back until it is over.`);
      if (endsInDoubleBattle(node)) {
        await say("Two leaders wait at the end, and they fight together! The first two in your party will face them.");
      }
    }
    if (node.biome !== undefined) {
      this.travelTo(node.biome);
    }
  }

  private async chooseBiome(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<BiomeId> {
    const map = new RouteScreen(session, node);
    const biome = await map.ask();
    map.close();
    return biome;
  }

  private travelTo(biome: BiomeId): void {
    if (globalScene.arena.biomeId === biome) {
      return;
    }
    if (globalScene.pokelockeStaged) {
      globalScene.pokelockeBiomeChanged = true;
      globalScene.phaseManager.unshiftNew("SwitchBiomePhase", biome);
    } else {
      // Nothing is on screen yet, so the arena can simply be swapped.
      globalScene.newArena(biome);
      globalScene.arena.init();
    }
  }

  private recallParty(): void {
    const { phaseManager } = globalScene;
    if (!globalScene.pokelockeStaged) {
      return;
    }
    globalScene.getPlayerParty().forEach((pokemon, index) => {
      if (pokemon.isOnField()) {
        phaseManager.unshiftNew("ReturnPhase", index);
      }
    });
    if (!globalScene.trainer.visible) {
      phaseManager.unshiftNew("ShowTrainerPhase");
    }
  }
}
