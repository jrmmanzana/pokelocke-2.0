/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokemonType } from "#enums/pokemon-type";
import { TrainerType } from "#enums/trainer-type";
import { createTrainer, trainerStep } from "#pokelocke/run/run-generator";
import {
  endsInDoubleBattle,
  PokelockeNodeKind,
  type PokelockeNodePlan,
  type PokelockeStepPlan,
} from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

/** Trainers that the game has names and sprites for as a pair. An empty list of types means "anything". */
const DUOS: readonly { trainerType: TrainerType; types: readonly PokemonType[] }[] = [
  { trainerType: TrainerType.ACE_TRAINER, types: [] },
  { trainerType: TrainerType.VETERAN, types: [] },
  { trainerType: TrainerType.BREEDER, types: [] },
  { trainerType: TrainerType.BACKPACKER, types: [] },
  { trainerType: TrainerType.PSYCHIC, types: [PokemonType.PSYCHIC] },
  { trainerType: TrainerType.SCIENTIST, types: [PokemonType.ELECTRIC, PokemonType.POISON, PokemonType.STEEL] },
];

/** Before this many badges, hardly anyone has two Pokemon to spare. */
const FIRST_BADGE = 2;
const DUOS_PER_RUN = 3;

/**
 * The routes on which a pair of trainers offers a double battle.
 * One is on the way to the double gym, where the player can get a feel for it.
 */
export function getDuoRouteIds({ runSeed, generatedPlan: { nodes } }: PokelockeSessionData): string[] {
  const picker = new SeededPicker(`${runSeed}-duos`);
  const gyms = nodes.filter(node => node.kind === PokelockeNodeKind.GYM);
  const routesByGym = new Map<PokelockeNodePlan, string[]>(gyms.map(gym => [gym, []]));
  let badges = 0;
  for (const node of nodes) {
    if (node.kind === PokelockeNodeKind.GYM) {
      badges++;
    } else if (node.kind === PokelockeNodeKind.ROUTE && badges >= FIRST_BADGE) {
      routesByGym.get(gyms[badges])?.push(node.id);
    }
  }
  const doubleGym = gyms.find(endsInDoubleBattle);
  const warmUp = doubleGym ? picker.pickUnique(routesByGym.get(doubleGym)!, 1) : [];
  const others = [...routesByGym.values()].flat().filter(id => !warmUp.includes(id));
  return [...warmUp, ...picker.pickUnique(others, DUOS_PER_RUN - warmUp.length)];
}

/** The pair that waits just before the last trainer of a route, unless the player has already met it. */
export function getUpcomingDuo(session: PokelockeSessionData): PokelockeStepPlan | null {
  const next = getPokelockeBattleSequence(session.generatedPlan)[session.progress.nextBattleIndex];
  if (
    !next?.endsNode
    || next.node.kind !== PokelockeNodeKind.ROUTE
    || session.progress.metDuoNodeIds?.includes(next.node.id)
    || !getDuoRouteIds(session).includes(next.node.id)
  ) {
    return null;
  }
  const { badges } = session;
  const id = `${next.node.id}-duo`;
  const picker = new SeededPicker(`${session.runSeed}-${id}`);
  const { trainerType, types } = picker.pick(DUOS);
  const base = next.node.levelCap - 4;
  const step = trainerStep(
    createTrainer(picker, {
      id,
      threatBand: "veryHigh",
      trainerType,
      types,
      levels: badges < 4 ? [base, base, base + 1] : [base, base, base + 1, base + 1],
      maxCost: 3 + Math.floor(badges / 2),
      heldItems: 2,
      badges,
      minTotal: badges >= 5 ? 440 : 0,
      isPair: true,
    }),
  );
  return { ...step, isOptional: true };
}

/** Remember the player's answer, and make the battle the next one if it was a yes. */
export function answerDuo(session: PokelockeSessionData, duo: PokelockeStepPlan, isAccepted: boolean): void {
  const { node, step } = getPokelockeBattleSequence(session.generatedPlan)[session.progress.nextBattleIndex];
  session.progress.metDuoNodeIds ??= [];
  session.progress.metDuoNodeIds.push(node.id);
  if (isAccepted) {
    node.steps.splice(node.steps.indexOf(step), 0, duo);
  }
}
