/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { TrainerSlot } from "#enums/trainer-slot";
import { type BattleOfferKind, createBattleOffer } from "#pokelocke/encounters/battle-offers";
import { createPlannedTrainer } from "#pokelocke/run/battle-setup";
import type { PokelockeNodePlan, PokelockeTrainerPlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { EncounterScreen } from "#pokelocke/ui/encounter-screen";
import { withScreen } from "#pokelocke/ui/scene-change";
import { trainerConfigs } from "#trainers/trainer-config";

/** Trainers introduce themselves, so they have to have the same name in the battle. */
export function introduce(plan: PokelockeTrainerPlan, waveIndex: number): { name: string; spriteKeys: string[] } {
  let name = "";
  let spriteKeys: string[] = [];
  globalScene.executeWithSeedOffset(() => {
    const trainer = createPlannedTrainer(plan);
    plan.nameKey = trainer.nameKey;
    plan.partnerNameKey = trainer.partnerNameKey;
    name = trainer.getName(TrainerSlot.NONE, true);
    spriteKeys = [trainer.getKey(), ...(plan.isPair ? [trainer.getKey(true)] : [])];
    trainer.destroy();
  }, waveIndex);
  return { name, spriteKeys };
}

/** Let a trainer, or a pair of them, offer a battle. If the player agrees, it becomes the next one. */
export async function meetChallenger(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  kind: BattleOfferKind,
): Promise<void> {
  // It takes two Pokemon to face a pair.
  const isPair = kind === "duo" && globalScene.getPokemonAllowedInBattle().length >= 2;
  const offer = createBattleOffer(session, node, isPair ? "duo" : "trainer");
  const { opponent, prize } = offer;
  const waveIndex = session.progress.nextBattleIndex + 1;
  const { name, spriteKeys } = introduce(opponent!, waveIndex);
  const money = globalScene.getWaveMoneyAmount(trainerConfigs[opponent!.trainerType].moneyMultiplier, waveIndex);

  await withScreen(
    () => EncounterScreen.open(name, ...spriteKeys),
    async screen => {
      screen.showOffer({ team: opponent!.team.length, prize: prize!, money });
      const isAccepted = await screen.pick(
        isPair
          ? "We only ever fight as a team. How about a double battle, your first two against ours?"
          : "Hey, you look strong! How about a battle?",
        [
          { label: "Accept", value: true },
          { label: "No, thanks", value: false },
        ],
      );
      if (isAccepted) {
        node.steps.push(offer);
      }
      await screen.talk(isAccepted ? "Great! Take your time and get ready." : "No hard feelings. Safe travels!");
    },
  );
}
