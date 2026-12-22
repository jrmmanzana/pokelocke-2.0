import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { BattleType } from "#enums/battle-type";
import type { BiomeId } from "#enums/biome-id";
import { getBiomeLabel } from "#pokelocke/content/biome-route-pools";
import { getPokelockeRouteItemReward } from "#pokelocke/content/route-item-rewards";
import { addPokelockeBagItem } from "#pokelocke/items/bag";
import { syncPokelockeHeldItemSlots } from "#pokelocke/items/held-item-bridge";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { canUseMedicine, getMedicineEntries } from "#pokelocke/items/medicine";
import { recordCatches, recordClearedNode } from "#pokelocke/rules/unlocks";
import { buryFaintedPokemon } from "#pokelocke/run/living-box";
import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import {
  isPokelockeRunComplete,
  isTownDue,
  isWildStep,
  type PokelockeBattlePlan,
  peekNextPokelockeBattle,
  settlePokelockeBattle,
} from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { TOWN_UPGRADES, unlockTownUpgradeForNode } from "#pokelocke/town/town-upgrades";
import { choose, getTypeName, say } from "#pokelocke/ui/menu";
import { announceUnlocks } from "#pokelocke/ui/unlocks";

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

    if (isTownDue(session)) {
      this.recallParty();
      phaseManager.unshiftNew("PokelockeTownPhase", "arrive");
      phaseManager.unshiftNew("PokelockeTransitionPhase");
      return this.end();
    }

    const next = peekNextPokelockeBattle(session)!;
    if (next.step === next.node.steps[0]) {
      await this.enterNode(next.node);
    } else {
      this.offerMedicine(session);
    }

    phaseManager.pushNew("NewBattlePhase", true);
    this.end();
  }

  /** Apply everything the last battle earned or cost. */
  private async settle(session: PokelockeSessionData, battle: PokelockeBattlePlan): Promise<void> {
    for (const itemId of syncPokelockeHeldItemSlots(globalScene)) {
      await say(`The held ${getPokelockeItemLabel(itemId)} was used up.`);
    }

    for (const name of buryFaintedPokemon(session)) {
      await say(`${name} was laid to rest in the death box.`);
    }

    if (isWildStep(battle)) {
      await this.claimRouteItem(session, battle.node);
    }

    const system = globalScene.gameData.pokelocke;
    await announceUnlocks(recordCatches(system, session));
    if (!battle.endsNode) {
      return;
    }
    if (battle.node.badgeNumber) {
      await say(`Badge ${battle.node.badgeNumber} of 8 earned!`);
    } else if (battle.node.kind === PokelockeNodeKind.EVIL_TEAM) {
      await say(`${session.generatedPlan.evilTeamName} has been driven out!`);
    }

    const upgrade = unlockTownUpgradeForNode(system, battle.node.id);
    if (upgrade) {
      await say(`New in town, for this run and every run after: ${TOWN_UPGRADES[upgrade].label}!`);
    }
    await announceUnlocks(recordClearedNode(system, session, battle));
  }

  private async claimRouteItem(session: PokelockeSessionData, node: PokelockeNodePlan): Promise<void> {
    const { claimedRouteItemRewardIds } = session.progress;
    const reward = node.itemRewardId ? getPokelockeRouteItemReward(node.itemRewardId) : null;
    if (!reward || claimedRouteItemRewardIds.includes(reward.id)) {
      return;
    }
    claimedRouteItemRewardIds.push(reward.id);
    addPokelockeBagItem(session, reward.itemId, reward.quantity);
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

  private async enterNode(node: PokelockeNodePlan): Promise<void> {
    if (node.kind === PokelockeNodeKind.ROUTE) {
      node.selectedBiome ??= await this.chooseBiome(node);
      this.travelTo(node.selectedBiome);
      return;
    }

    if (node.kind === PokelockeNodeKind.CHAMPION) {
      await say("Only the Champion remains.");
    } else {
      const type = node.type === undefined ? "" : ` (${getTypeName(node.type)})`;
      await say(`${node.label}${type}: there is no turning back until it is over.`);
    }
    if (node.biome !== undefined) {
      this.travelTo(node.biome);
    }
  }

  private chooseBiome(node: PokelockeNodePlan): Promise<BiomeId> {
    return choose(
      `${node.label}: where will you go? Each route has one catch.`,
      (node.biomeChoices ?? []).map(biome => ({ label: getBiomeLabel(biome), value: biome })),
    );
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

  /** Items cannot be used in battle, so this is the only chance to patch up during a gauntlet. */
  private offerMedicine(session: PokelockeSessionData): void {
    const party = globalScene.getPlayerParty();
    if (getMedicineEntries(session).some(entry => party.some(pokemon => canUseMedicine(entry.itemId, pokemon)))) {
      globalScene.phaseManager.unshiftNew("PokelockeMedicinePhase");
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
