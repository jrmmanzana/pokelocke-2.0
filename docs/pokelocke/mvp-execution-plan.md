<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Pokelocke MVP Execution Plan

This is the implementation map for turning the current PokeRogue repo into the first playable Pokelocke demo. The MVP target
is one mini-run with starter selection, town prep, two route pairs, two gyms, Nuzlocke deaths, family dupes, and legacy
starter carryover.

## Guiding Approach

Build Pokelocke as a new game mode first. Keep the existing battle engine working while routing only the new mode through
node-based run state. Once the MVP loop works, remove or hide old PokeRogue surfaces that are no longer part of this game.

## Milestone 0: Repo Orientation And Guardrails

Deliverables:

- keep this `docs/pokelocke/` plan folder as the source of truth
- add a short developer note to future PRs when code changes cross generic engine files and Pokelocke feature files
- confirm local commands for `pnpm test`, `pnpm typecheck`, and targeted Vitest files

Acceptance:

- no gameplay changes yet
- docs explain what is reused, replaced, and deferred

## Milestone 1: New Mode And Save Shape

Goal: create a selectable or developer-forced Pokelocke mode that can boot without changing existing Classic/Endless behavior.

Primary files:

- `src/enums/game-modes.ts`
- `src/game-mode.ts`
- `src/@types/save-data.ts`
- `src/system/game-data.ts`
- `src/system/version-migration/`
- `src/phases/select-starter-phase.ts`
- `src/ui/handlers/title-ui-handler.ts`

Tasks:

- add `GameModes.NUZLOCKE_ROGUELITE`
- add `getGameMode()` config for the new mode
- add optional `pokelocke` fields to session and system save data
- initialize empty Pokelocke run state after starter selection
- make save/load tolerate missing Pokelocke fields
- add a dev path to start the mode before the final title UI is polished

Acceptance:

- Classic mode still starts
- Pokelocke mode starts from a starter and saves a session
- reloading a Pokelocke session restores the same mode and seed

## Milestone 2: Deterministic Run Generator

Goal: generate the mini-run plan once and persist it.

Primary files:

- `src/pokelocke/run/run-generator.ts`
- `src/pokelocke/run/run-state.ts`
- `src/pokelocke/run/run-node.ts`
- `src/pokelocke/content/biome-route-pools.ts`
- `src/pokelocke/content/gym-plan.ts`
- `src/pokelocke/content/trainer-plan.ts`

Tasks:

- define route, trainer, gym, reward, and shop plan types
- generate 4 route nodes for MVP
- generate 2 gym nodes with non-repeating types
- generate 3 biome choices per route node
- generate stable item rewards and trainer plan ids
- store selected biome only after the player chooses it

Acceptance:

- same seed creates the same generated plan
- different seed creates meaningfully different route/gym plans
- save/load preserves generated plan and selected choices

## Milestone 3: Node-Based Battle Flow

Goal: replace wave-derived progression with route node progression in Pokelocke mode.

Primary files:

- `src/battle-scene.ts`
- `src/battle.ts`
- `src/phases/new-battle-phase.ts`
- `src/phases/check-interlude-phase.ts`
- `src/phases/select-biome-phase.ts`
- new `src/phases/pokelocke-*.ts` phases
- `src/phase-manager.ts`

Tasks:

- create a run node provider that returns the next battle or reward
- route `BattleScene.newBattle()` through that provider for `NUZLOCKE_ROGUELITE`
- map route node steps to one wild encounter, one item reward, and two trainer battles
- add a town transition after each route pair and gym
- add gym commitment flow with trainer gauntlet then leader
- keep `waveIndex` as an internal battle counter if needed, but stop using it as the player-visible structure

Acceptance:

- MVP run advances through town, route, route, gym, route, route, gym
- reload does not reroll the current or future node contents
- existing Classic battle generation remains unchanged

## Milestone 4: Nuzlocke Rules

Goal: make death, catch limits, dupes clause, and level caps real.

Primary files:

- `src/pokelocke/rules/nuzlocke-rules.ts`
- `src/pokelocke/rules/dupes-clause.ts`
- `src/pokelocke/rules/death-box.ts`
- `src/phases/attempt-capture-phase.ts`
- `src/phases/faint-phase.ts`
- `src/phases/exp-phase.ts`
- `src/phases/level-up-phase.ts`
- `src/ui/handlers/command-ui-handler.ts`

Tasks:

- record one catch opportunity per route
- consume the route catch on success, faint, or flee
- block valid encounters from already caught evolution families
- record player deaths with route, level, and battle context
- prevent dead Pokemon from being used in battle
- disable in-battle item usage in Pokelocke mode
- disable battle XP or clamp it so town leveling owns progression
- enforce current level cap

Acceptance:

- a fainted Pokemon appears in the death box and cannot battle again
- a failed route catch cannot be retried
- evolution relatives are blocked by dupes clause
- no party member can exceed the current cap

## Milestone 5: Town MVP

Goal: make the prep hub usable enough to test the real loop.

Primary files:

- `src/pokelocke/town/town-state.ts`
- `src/pokelocke/town/town-upgrades.ts`
- `src/pokelocke/town/shop-inventory.ts`
- `src/ui/handlers/pokelocke-town-ui-handler.ts`
- `src/ui/handlers/pokelocke-level-cap-ui-handler.ts`
- `src/ui/handlers/pokelocke-death-box-ui-handler.ts`
- `src/enums/ui-mode.ts`
- `src/ui/ui.ts`

Tasks:

- add town menu
- heal living Pokemon
- view and manage party/box
- view death box
- level one Pokemon or all party members to cap
- add basic mart stock
- unlock move relearner after gym 1

Acceptance:

- player can prepare before each route pair and gym
- move relearner is unavailable before gym 1 and available after gym 1
- town systems expand options without permanent combat stat boosts

## Milestone 6: Legacy Starters And Run End

Goal: make failed runs productive without permanent snowballing.

Primary files:

- `src/pokelocke/rules/legacy-starters.ts`
- `src/pokelocke/content/starter-pools.ts`
- `src/ui/handlers/starter-select-ui-handler.ts`
- `src/system/game-data.ts`
- `src/phases/game-over-phase.ts`
- `src/phases/post-game-over-phase.ts`

Tasks:

- track all caught families in the current run
- regress evolved catches to configured starter forms
- write previous-run starter options when a run ends
- include previous-run options in the next starter pool
- keep base starters always available
- avoid carrying temporary options beyond one run

Acceptance:

- catching a Pokemon adds its configured base form to the next run's starter options
- the option appears even if that Pokemon died later
- after another run, older temporary options expire unless permanently unlocked

## Milestone 7: MVP Balance And Content Pass

Goal: make the mini-run playable and worth testing.

Primary files:

- `src/pokelocke/content/`
- `src/data/trainers/`
- `src/data/balance/`
- `src/modifier/`
- locales for new text

Tasks:

- select 3-5 MVP biomes
- curate 40-80 Pokemon for route pools
- create two gym type plans and leader teams
- add route trainer archetypes
- tune level caps and money rewards
- tune basic item rewards and shop inventory
- remove or hide rewards that violate the product pillars

Acceptance:

- one full MVP run can be completed or lost
- difficulty comes from team, catches, death, and preparation
- the player has meaningful reasons to rotate box members

## Milestone 8: Test And Stabilize

Goal: protect the new loop from regressions before expanding scope.

Test targets:

- deterministic run generation
- save/load of generated plan
- route catch consumption
- family dupes
- death box behavior
- level cap enforcement
- town unlock milestones
- legacy starter rollover
- Classic mode smoke tests

Acceptance:

- targeted tests cover the new run services
- at least one integration test covers a minimal Pokelocke route node
- typecheck passes
- Classic mode still boots and battle generation tests remain green

## First Implementation Slice

The first code slice should be intentionally small:

1. Add `NUZLOCKE_ROGUELITE` as a game mode.
2. Add optional Pokelocke session/system save fields.
3. Add `src/pokelocke/run` types and a deterministic MVP run generator.
4. Add tests for generator determinism and non-repeating gym types.
5. Add a developer-only way to start the new mode.

This gives the rest of the work a stable spine without touching battle resolution yet.

