<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Pokelocke Product Plan

This document captures the target game we are building on top of the PokeRogue codebase. It is the product contract for the
implementation roadmap in [mvp-execution-plan.md](./mvp-execution-plan.md) and the engine conversion plan in
[engine-extraction.md](./engine-extraction.md).

## Vision

Pokelocke is a browser-based strategic Nuzlocke roguelite. The core question is not "how do I optimize one permanent team?"
but "which Pokemon from my living box should I bring to the next committed challenge?"

The game should feel like a streamlined cross between:

- a hardcore randomized Nuzlocke
- a ROM hack boss gauntlet
- PokeRogue's fast battle and biome structure
- Slay the Spire-style route planning

The primary verbs are prepare, draft, catch, rotate, commit, battle, and recover. The game should avoid overworld travel,
grinding, breeding, EV micromanagement, and exact open-team-sheet calculation as primary play.

## Design Pillars

### Preparation Over Grinding

There is no XP grind. Town allows manual leveling up to the current cap. Battle XP should be removed, disabled, or treated as
a non-progression reward once the Nuzlocke mode is active.

### Box Management Is the Main Game

The living box matters as much as the active party. Players are expected to rotate team members between routes, gyms, evil
team segments, Victory Road, and the Elite Four.

### Imperfect Information

Players should know the next major context:

- current level cap
- next gym type
- available biome route choices
- route theme and rough reward context
- Elite Four types before final draft

Players should not know exact trainer teams, movesets, held items, enemy IVs, or full open team sheets by default.

### Wider, Not Stronger, Meta Progression

Run-to-run progression unlocks options and information, not permanent combat power. Good unlocks include town systems,
starter options, shop categories, biomes, and archive knowledge. Bad unlocks include permanent stat boosts, permanent
catch-rate boosts, permanent money multipliers, egg moves, passive buffs, or starting with multiple Pokemon.

Two deliberate exceptions, from `run-variety-plan.md`: whatever was caught in the last run starts the next one with perfect
IVs and a nature that the player picks, and the professor hands over a second Pokemon before gym 1.

### Simple Rules, Deep Decisions

The MVP should prove the loop with fewer systems, not reproduce all of Pokemon. Defer EV training, nature hunting, ability
capsules, breeding, helper calculators, complex recommendation systems, and overworld exploration.

## Run Structure

The long-run target structure is:

1. Starter selection
2. Town preparation
3. Choose 1 of 3 biome routes
4. Route node
5. Choose 1 of 3 biome routes
6. Route node
7. Town preparation
8. Gym commitment
9. Repeat until 8 badges
10. Evil team segment around badge 4, followed by a guaranteed legendary
11. Victory Road or final gauntlet
12. Elite Four draft
13. Elite Four
14. Champion

### Route Node

Each route node contains:

- one wild encounter
- one random item reward
- two required trainer battles

Routes are short because the strategic weight is in the biome choice and the catch, not in repeated filler battles.

### Gym Commitment

Gym rules:

- the gym type is revealed before entry
- town prep is allowed before entry
- no retreat after entry
- 2-3 gym trainers
- one gym leader
- no in-battle items
- fainting causes permanent death

### Evil Team Segment

The evil team segment should land after badge 4 in the full game. It exists to break up the gym loop and test box depth.

Suggested structure:

1. Trainer gauntlet
2. Admin battle
3. Optional heal or checkpoint
4. Second trainer gauntlet
5. Boss battle

### Elite Four Draft

Before the Elite Four:

- reveal all Elite Four types
- allow the player to draft a final team of 6 from the living box
- lock the team when the Elite Four begins
- disable PC changes until the Champion is defeated or the run ends

## Nuzlocke Rules

Core rules:

- one catch per route
- if the encounter faints or flees, the route catch is lost
- if a player Pokemon faints, it is permanently dead
- no items in battle
- level caps are enforced
- manual town leveling can reach but never exceed the current cap

Family dupes clause:

- if the player has caught any Pokemon in an evolution family, that family is blocked from future valid route encounters
- evolved catches count as the family and regress to configured starter forms for legacy carryover

Death box tracking:

- species and form
- nickname
- route caught
- level died
- battle or node where death occurred
- optional cause of death

## Town Systems

The town is a menu-driven prep hub. Initial MVP systems:

- PokeCenter heal
- PC and box management
- death box view
- level to cap
- basic mart
- move relearner after gym 1

Later systems:

- evolution shop after gym 2
- held item shop after gym 3
- TM shop after gym 4
- advanced stock after the evil team arc
- final draft tools before the Elite Four

A mall sells everything early: one is guaranteed per run, with a chance of a second. Ordinary marts sometimes have one
of these counters open for a single visit.

Town upgrades are milestone-based. They must not be tied to raw run count because that encourages fast-reset grinding.

## Progression Layers

### Legacy Starter System

At the start of a run, the starter pool is:

```text
base starter pool
+
eligible Pokemon caught in the immediately previous run
+
permanent achievement starter unlocks
```

The player chooses one starter. Only the immediately previous run contributes temporary starter options. A caught Pokemon
counts even if it later dies. Evolved catches regress to a configured starter-legal form, such as Salamence to Bagon or
Gyarados to Magikarp.

### Town Upgrade System

Suggested milestones:

- start: heal, PC, level to cap, basic mart
- beat gym 1: move relearner
- beat gym 2: evolution shop
- beat gym 3: held item shop
- beat gym 4: TM shop
- beat evil team arc: advanced shop stock
- first Elite Four entry: final prep and draft UI polish
- first Champion win: challenge modes and cosmetics

### Achievement Starter Unlocks

Achievement unlocks permanently expand the base starter pool. Thresholds should remain reasonable because family dupes
reduces repeated catch opportunities.

Examples:

- catch 3 Water families: unlock Poliwag
- catch 3 Steel families: unlock Aron
- beat gym 3: unlock Riolu
- beat evil team boss: unlock Larvitar
- enter Elite Four: unlock Dratini
- win a run: unlock Beldum
- catch a legendary and win that run under a condition: unlock a legendary, each with its own condition

## Seeded Run Generation

At run start, generate and persist:

- gym type order
- Elite Four type order
- Champion profile
- biome options per route choice
- route encounter tables
- trainer teams
- boss teams
- shop inventories
- item rewards

The same run seed must produce the same run plan. Reloading should not reroll trainer teams, route rewards, shop inventory,
or boss content.

## MVP Scope

The MVP proves one complete mini-run:

```text
starter choice
town
biome route
biome route
gym 1
town upgrade: move relearner
biome route
biome route
gym 2
demo boss or end card
legacy starter carryover
```

MVP content target:

- 3-5 biomes
- 40-80 Pokemon
- 2 gyms
- 1 basic town
- PC and box management
- level to cap
- basic shop
- move relearner
- legacy starter system
- family dupes clause
- death box

