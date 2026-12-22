# Pokelocke Full Run

How the full run is built, for anyone changing it. The design itself lives in `product-plan.md`.

## Flow

Every way a battle can end leads to `NewBattlePhase`. In Pokelocke it hands over to `PokelockeTransitionPhase`, which:

1. settles the last battle (used-up held items, deaths, route item, badge, town upgrade)
2. ends the run after the Champion
3. opens town if one is due
4. asks for a biome at the start of a route, or commits to a gym
5. offers medicine between battles, since items cannot be used in battle
6. starts the next battle

## Where Things Live

| Path | Purpose |
| --- | --- |
| `src/pokelocke/run/run-generator.ts` | Builds the whole run from its seed: nodes, trainers, levels |
| `src/pokelocke/run/run-progress.ts` | Which battle is next, badges, town visits |
| `src/pokelocke/run/battle-setup.ts` | Turns a planned battle into real enemies |
| `src/pokelocke/content/` | Level caps, gym leaders, biomes, route items, species strength limits |
| `src/pokelocke/town/` | Shop stock, TMs, upgrades |
| `src/pokelocke/rules/legacy-starters.ts` | Legacy starters and permanent unlocks |
| `src/phases/pokelocke-*.ts` | Everything the player sees between battles |

## Changing Balance

Level caps are in `gym-plan.ts`. Trainer levels, team sizes and strength limits are set per node in `run-generator.ts`.
Changing the shape of the generated plan requires raising `POKELOCKE_PLAN_VERSION`; saves with an older plan restart from
the first town.

## Rules Worth Knowing

- Two routes run back to back without a town visit, so wild Pokemon appear close to the level cap.
- Town upgrades are kept between runs. They add services, not power.
- If the whole party faints the run is over, even if there are Pokemon in the box.
- Menus opened during a screen fade must go through `ui/menu.ts`, which waits for the fade to finish.
