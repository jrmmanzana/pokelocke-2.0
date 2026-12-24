#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Pokelocke contributors
#
# SPDX-License-Identifier: AGPL-3.0-only
"""Turn the output of the simulated runs into a table; see docs/pokelocke/simulated-runs.md."""

import collections
import json
import sys


def describe(fight):
    """A sort key and a name for the kind of fight."""
    badges, kind, step = fight["badges"], fight["kind"], fight["step"]
    if fight["isRival"]:
        number = int(step.rsplit("-", 1)[1])
        return [(0, 0), (3, 5), (8, 1)][number - 1], f"Rival {number}"
    if kind == "route":
        return (badges, 0), f"Routes with {badges} badges"
    if kind == "gym":
        is_leader = "leader" in step
        return (badges, 7 + is_leader), f"Gym {badges + 1} {'leader' if is_leader else 'trainers'}"
    if kind == "evilTeam":
        is_boss = step.endswith("boss")
        return (badges, 5 + is_boss), "Hideout boss" if is_boss else "Hideout, others"
    if kind == "victoryRoad":
        return (8, 0), "Victory Road trainers"
    if kind == "eliteFour":
        return (8, 1 + int(step[-1])), f"Elite Four {step[-1]}"
    return (8, 9), "Champion"


def main(path):
    with open(path, encoding="utf-8") as file:
        fights = [json.loads(line) for line in file]
    groups, runs = collections.defaultdict(list), collections.defaultdict(list)
    for fight in fights:
        groups[describe(fight)].append(fight)
        runs[fight["seed"]].append(fight)

    print(f"{len(runs)} runs, {len(fights)} fights, {sum(f['outcome'] == 'stuck' for f in fights)} stuck\n")
    print(f"{'Fight':24}{'Fights':>7}{'Won %':>7}{'Lost Pokemon':>14}{'Turns':>7}{'Party':>7}")
    for (_, name), group in sorted(groups.items()):
        mean = lambda key: sum(fight[key] for fight in group) / len(group)
        won = 100 * sum(fight["outcome"] == "won" for fight in group) / len(group)
        print(f"{name:24}{len(group):7}{won:7.0f}{mean('fainted'):14.2f}{mean('turns'):7.1f}{mean('partySize'):7.1f}")

    print("\nRuns that got at least this many badges:")
    for badges in range(9):
        print(f"  {badges}: {sum(max(fight['badges'] for fight in run) >= badges for run in runs.values())}")


if __name__ == "__main__":
    main(sys.argv[1])
