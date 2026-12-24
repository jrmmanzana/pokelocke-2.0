<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Competitive Sets Plan

Design discussed on 2026-12-23. Built so far: the data (section 2), the level check (section 3), and sets for gym aces, the
Elite Four and the Champion. Still to do: guarantees for standard gym sets
(section 4). Simulated runs are in `simulated-runs.md`.
The AI (section 6) is done, along with playstyles that also shape the teams, the Champion's included (section 5); see
`full-run.md`. This is for the normal game, and comes before `pvp-plan.md`, which reuses it.
Points marked *(proposal)* were suggested but not explicitly agreed.

## Goal

Important opponents use real competitive sets, from Pokemon Showdown's Random Battles. Those sets are made for random
teams, so each one works on its own. Early opponents stay reasonable: nobody should lose a Pokemon to a Close Combat at gym 1.

## 1. Who gets what

| Opponent | Sets |
| --- | --- |
| Route trainers, gym trainers, hideout, Victory Road | As today |
| Gym leaders, the ace | A competitive set, checked against its level (section 3) |
| Gym leaders, everyone else | A standard gym set (section 4) |
| Elite Four | Competitive sets for the whole team |
| Champion | Competitive sets for the whole team, built to fit together (section 5) |

Leaders keep their signature species. In a double gym, each leader's ace counts as an ace *(proposal)*.
The last town warns the player: "The Elite Four don't fight like gym leaders." *(proposal)*

## 2. The data

Source: `data/random-battles/<gen>/sets.json` in `smogon/pokemon-showdown`, MIT licensed. Keep its copyright notice (REUSE).
Import it with a script into a file in the repository, pinned to a commit. Never fetch it while the game runs.

Each species has a `level` and a list of `sets`, each with a `role`, a `movepool`, `abilities` and `teraTypes`.
**A movepool can hold more than four moves, and there are no items or natures in the file.** Showdown's code picks those
(`teams.ts`). Write a small picker for moves and items instead of porting all of it.

Coverage of the game's species, checked on 2026-12-23. Regional forms are not counted, and names were matched loosely, so
the figures are approximate:

| Stage | Newest generation, with `gen9baby` | With older generations |
| --- | --- | --- |
| Fully evolved | 403 of 575 | Nearly all |
| Middle stage | 10 of 118 | Hardly any more |
| First stage | 230 of 334 | Hardly any more |

So use `gen9`, then `gen9baby`, then `gen8` and older. Middle stages need the fallback in section 3.

Drop from every set:

- moves and abilities that the game does not implement
- Explosion, Destiny Bond, Healing Wish and anything else that faints its user (see `rules/fair-moves.ts`)
- the "Tera Blast user" role, unless the Pokemon is an ace that Terastallizes

## 3. Level check

Gym caps are 14, 21, 27, 33, 42, 48, 54 and 60. The sets are made for about level 62 to 100, and the baby sets for full
movepools at a low level. For each Pokemon:

1. Take the evolution that suits its level, as today.
2. Allow a move only from the level given by `getReminderLevel` (`rules/move-levels.ts`): the level where its family learns
   it, or else where the average learner does. This also covers TMs and egg moves, which would otherwise be legal at level 14.
3. Replace a move that is too early with the closest allowed one: same type and category, but weaker, such as Brick Break
   for Close Combat.
4. If two or more moves need replacing, try another set of the species.
5. If nothing fits, or there is no set, adapt the set of its evolution with the same rules, then fall back to section 4.

Early gyms will often reach step 5. That is intended.

### Items

`content/enemy-items.ts` already holds strong items back by badge. Keep those limits for gym aces, and choose the item that
best suits the set's role among the allowed ones. It leaves Choice items out because an AI stuck on one move is a gift.
Keep that for the AI.

## 4. Standard gym sets

Keep generating these (`src/ai/ai-moveset-gen.ts`), then guarantee:

- at least one good attack of its own type
- an attack that hits other types, if it can have one
- no useless moves

## 5. Building the Champion's team

Pick one Pokemon at a time, ace first, as Showdown does. Everything eligible starts with the same weight, then:

- **much more likely:** resists or is immune to a type that the team is weak to
- **more likely:** brings a type the team lacks, works with the ace, or has a role nobody has
- **much less likely:** shares a type with the team
- **never:** a repeated species, or a third Pokemon of one type

Weather is a nudge, not a rule. With a rain setter on the team, rain abilities and sets become likelier. Without one, prefer
a set that works on its own. Avoid two different weathers on a team.

The Elite Four are single-type teams, so for them only the repeated species rule applies.

### Strength

Showdown gives stronger Pokemon a lower level, so `level` works as a strength rating. It catches what base stats and starter
cost miss, such as a great ability. Only compare levels within one generation's file. Suggested order: Champion strongest,
then Elite Four, then late gym aces. No legendaries or mythicals *(proposal)*.

## 6. The AI has to be able to play them

Built on 2026-12-24: `run/boss-strategy.ts` values setup, status, hazards, weather, stalling and pivoting, and the playstyle of
a boss (`run/playstyles.ts`) decides how much. Support sets go to bosses whose playstyle asks for them.

## 7. Technical notes

- `PokelockeTeamMember` only has a species, level, item and Tera type. Moves are generated when the battle starts. It needs
  an optional set: moves, ability and nature, applied in `createPlannedEnemy` (`run/battle-setup.ts`).
- Choose sets with the seeded picker, so that a reload changes nothing.
- This changes the plan, so raise `POKELOCKE_PLAN_VERSION` and check `run/resume.ts` with a run in progress.
- Keep the import script's output small, since it ships to the browser.

## 8. Build order

1. Import script, filters and a coverage report
2. Level check, with tests at every gym cap
3. Gym aces and the standard gym set guarantees
4. Elite Four and Champion teams
5. AI check and simulated runs, comparing how often the player loses Pokemon before and after

Tests should prove, over many seeds, that no opponent has a move before its allowed level, an unimplemented move, or a banned one.
