<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# PokeRogue Engine Extraction Plan

This document maps the existing PokeRogue repo into the Pokelocke architecture. The goal is to strip PokeRogue down into a
reusable battle engine, data layer, save layer, and UI toolkit, then replace the current endless wave loop with a seeded
Nuzlocke route/town/gym run controller.

## Current Engine Pieces To Keep

Keep these as engine foundations:

- TypeScript, Vite, Phaser setup: `src/main.ts`, `src/loading-scene.ts`, `src/battle-scene.ts`
- phase system: `src/phase-manager.ts`, `src/phase-tree.ts`, `src/phase.ts`, `src/phases/`
- battle state and battle flow: `src/battle.ts`, `src/turn-command-manager.ts`, core battle phases
- Pokemon model and sprites: `src/field/pokemon.ts`, `src/sprites/`, `assets/`
- move, ability, status, terrain, weather, type data: `src/data/`, `src/enums/`
- trainer framework: `src/field/trainer.ts`, `src/data/trainers/`
- seeded RNG helpers: `src/utils/common.ts`, `BattleScene.resetSeed()`, `BattleScene.executeWithSeedOffset()`
- save foundations: `src/system/game-data.ts`, `src/system/pokemon-data.ts`, `src/@types/save-data.ts`
- UI handler framework: `src/ui/ui.ts`, `src/ui/handlers/`, `src/enums/ui-mode.ts`
- localization plumbing: `locales/`, `src/plugins/i18n.ts`
- tests and mocks: `test/`

## Current Game Loop To Replace

PokeRogue is organized around `waveIndex`. That is useful as an internal battle counter, but it should stop being the
product-facing run structure for Pokelocke.

Primary replacement points:

- `GameModes` in `src/enums/game-modes.ts`: add a dedicated `NUZLOCKE_ROGUELITE` mode.
- `GameMode` in `src/game-mode.ts`: add mode flags or helper methods for node-based progression, no XP grind, Nuzlocke
  rules, and town interludes.
- `BattleScene.newBattle()` in `src/battle-scene.ts`: route battle generation through a run node provider for the new mode.
- `BattleScene.getNewBattleProps()` and `BattleScene.handleNonFixedBattle()`: stop deriving battle type only from
  `waveIndex`; read the next battle from seeded run state.
- `CheckInterludePhase` and `PhaseManager.onInterlude()`: replace every-10-wave interludes with node completion and town
  transition checks.
- `SelectBiomePhase`: replace link-based biome choice with 3 generated route options from run state.
- reward phases: replace PokeRogue modifier reward cadence with route item, money, gym reward draft, and shop economies.
- EXP phases: disable or bypass battle XP in Nuzlocke mode and move level advancement into town.
- faint handling: extend player faint handling so deaths are recorded and moved out of the living party/box.

## Proposed New Modules

Create a dedicated `src/pokelocke/` feature area for run logic that should not leak into the generic battle engine.

```text
src/pokelocke/
  run/
    run-state.ts
    run-generator.ts
    run-node.ts
    run-progress.ts
    level-caps.ts
  rules/
    nuzlocke-rules.ts
    dupes-clause.ts
    death-box.ts
    legacy-starters.ts
  town/
    town-state.ts
    town-upgrades.ts
    shop-inventory.ts
  content/
    biome-route-pools.ts
    gym-plan.ts
    trainer-plan.ts
    starter-pools.ts
```

Keep battle mechanics in the existing engine files. Put only Pokelocke-specific orchestration and data in this folder.

## Run State Model

Add Pokelocke-specific save data to `SessionSaveData` and global progression data to `SystemSaveData`.

Session-level state:

```ts
interface PokelockeSessionData {
  runId: string;
  runSeed: string;
  currentNodeId: string;
  currentLevelCap: number;
  badges: number;
  routeCatchLedger: RouteCatchLedgerEntry[];
  deathBox: DeathBoxEntry[];
  livingBox: PokemonData[];
  generatedPlan: GeneratedRunPlan;
  townState: TownState;
  eliteFourDraft?: EliteFourDraftState;
}
```

System-level state:

```ts
interface PokelockeSystemData {
  previousRunCaughtFamilies: number[];
  previousRunLegacyStarterOptions: number[];
  permanentStarterUnlocks: number[];
  townUpgradeUnlocks: string[];
  achievementProgress: Record<string, number>;
}
```

Prefer adding optional fields to existing save interfaces first, then make migrations explicit once the shape stabilizes.

## Generated Run Plan

Generate the plan once when the starter is confirmed and persist it.

```ts
interface GeneratedRunPlan {
  gymTypes: PokemonType[];
  eliteFourTypes: PokemonType[];
  championProfileId: string;
  routeNodes: RouteNodePlan[];
  gymNodes: GymNodePlan[];
  evilTeamNode?: EvilTeamNodePlan;
  shopInventories: Record<string, ShopInventoryPlan>;
}
```

Each route node should precompute:

- 3 biome choices
- selected biome, once chosen
- catch encounter pool
- item reward
- two trainer battle plans
- route catch status

Trainer and boss teams should be generated from the run seed and stable node ids, not from mutable phase ordering.

## Phase Flow For MVP

The MVP should introduce small phases that compose with existing battle phases:

- `PokelockeTownPhase`: opens town menu and routes to PC, heal, level cap, mart, move relearner, or next route/gym.
- `PokelockeSelectBiomePhase`: presents 3 route biome choices from `GeneratedRunPlan`.
- `PokelockeStartNodePhase`: sets the active node and queues the node's next battle or reward.
- `PokelockeNodeRewardPhase`: grants route item rewards or gym reward drafts.
- `PokelockeGymCommitPhase`: shows gym type and locks retreat once entered.
- `PokelockeDeathBoxPhase`: records fainted player Pokemon after battle resolution.
- `PokelockeRunCompletePhase`: writes legacy starter data and run summary.

Register new phases in `src/phase-manager.ts` only after their interfaces are narrow and tested. Avoid adding broad conditionals
to existing generic phases when a new Pokelocke-specific phase can own the behavior.

## UI Surfaces

Reuse the UI handler pattern in `src/ui/ui.ts`.

Add modes as needed:

- `POKELOCKE_TOWN`
- `POKELOCKE_BOX`
- `POKELOCKE_LEVEL_CAP`
- `POKELOCKE_MOVE_RELEARNER`
- `POKELOCKE_SHOP`
- `POKELOCKE_ROUTE_SELECT`
- `POKELOCKE_DEATH_BOX`
- `POKELOCKE_DRAFT`

MVP can initially use `OPTION_SELECT`, `PARTY`, and existing summary handlers where they fit, but first-class handlers will be
needed for box management, town systems, and Elite Four draft.

## Battle Rules Integration

Nuzlocke behavior should be enforced by rule services, not scattered checks.

Suggested service boundaries:

- `NuzlockeRules.canUseItemInBattle()`
- `NuzlockeRules.getCurrentLevelCap()`
- `NuzlockeRules.recordCatchAttempt(routeNodeId, pokemon)`
- `NuzlockeRules.recordDeath(pokemon, battleContext)`
- `DupesClause.isFamilyBlocked(speciesId, caughtFamilies)`
- `LegacyStarters.getNextRunOptions(previousRunLedger)`

Integration points:

- command UI should hide or disable in-battle item access in the new mode
- capture phase should consume the route catch whether the catch succeeds or fails
- faint phase should record deaths for player Pokemon
- allowed party checks should exclude dead Pokemon
- level up and EXP phases should respect the level cap and no-grind rules

## What To Defer

Defer these until the MVP loop is fun:

- full 8-gym run
- Elite Four draft
- advanced item stock
- all biome content
- evil team full arc
- permanent achievement catalog
- cosmetics and challenge modes
- complex enemy team preview tools
- exact battle calculator or helper suggestions

## Testing Strategy

Add tests around the new orchestration before broad content work:

- run generation is deterministic for a fixed seed
- gym and Elite Four type constraints hold
- route nodes expose exactly 3 biome choices
- route catch ledger consumes the catch after success, faint, or flee
- family dupes blocks evolution relatives
- player faint records a death and removes the Pokemon from living use
- level cap blocks over-leveling
- legacy starter options derive only from the immediately previous run
- save/load preserves generated run plan and active node

