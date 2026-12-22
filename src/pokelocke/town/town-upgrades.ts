/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";

/** Town facilities that open at a milestone and then stay open in every later run. */
export const TOWN_UPGRADES = {
  "move-relearner": { label: "Move Relearner", milestone: "beat gym 1" },
  "evolution-shop": { label: "More Evolution Items", milestone: "beat gym 2" },
  "held-item-shop": { label: "Held Item Shop", milestone: "beat gym 3" },
  "tm-shop": { label: "TM Shop", milestone: "beat gym 4" },
  "advanced-stock": { label: "Advanced Held Items", milestone: "beat the evil team" },
} as const;

export type TownUpgradeId = keyof typeof TOWN_UPGRADES;

const UPGRADE_BY_NODE: Record<string, TownUpgradeId> = {
  "gym-1": "move-relearner",
  "gym-2": "evolution-shop",
  "gym-3": "held-item-shop",
  "gym-4": "tm-shop",
  "evil-team": "advanced-stock",
};

export function hasTownUpgrade(system: PokelockeSystemData, upgrade: TownUpgradeId): boolean {
  return system.townUpgradeUnlocks.includes(upgrade);
}

/** Unlock whatever clearing this node earns. @returns The new upgrade, if there is one */
export function unlockTownUpgradeForNode(system: PokelockeSystemData, nodeId: string): TownUpgradeId | null {
  const upgrade = UPGRADE_BY_NODE[nodeId];
  if (!upgrade || hasTownUpgrade(system, upgrade)) {
    return null;
  }
  system.townUpgradeUnlocks.push(upgrade);
  return upgrade;
}

/** Whether every battle in a node has been won during this run. */
export function didClearNode(session: PokelockeSessionData, nodeId: string): boolean {
  const { nodes } = session.generatedPlan;
  const index = nodes.findIndex(node => node.id === nodeId);
  const battlesUpToNode = nodes.slice(0, index + 1).reduce((total, node) => total + node.steps.length, 0);
  return index >= 0 && session.progress.settledBattleIndex >= battlesUpToNode;
}
