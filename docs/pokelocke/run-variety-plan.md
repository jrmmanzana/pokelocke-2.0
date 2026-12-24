<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Pokelocke Run Variety Plan

Design agreed on 2026-12-23, and built the same day. `full-run.md` describes the result. "Today" below means before
that.

## Goals

- Fewer fights that are just mashing A, and more decisions where both answers can hurt.
- Tension that you can see coming on the top bar.
- A bad roll early on should not end a run. A bad choice can.
- Carried-over Pokemon have a higher ceiling, not a stronger start. The early game keeps its current difficulty.
- Small story beats, one text box each.

## 1. Routes

A route is: **a catch, the required trainers, then one encounter.**

| | Today | New |
| --- | --- | --- |
| Routes per stretch (between towns) | Always 2 | 2 short (1), 4 normal (2), 2 long (3) |
| Required trainers per route | 2 | Usually 1, sometimes 0 or 2, averaging 1 |
| Encounter at the end | None | Always 1 |
| Routes per run | 16 | 16 |

Limits:

- The stretch before gym 1 always has two routes.
- No long stretch before badge 2.
- The stretch before gym 5, after the hideout, has at least two routes.
- A long stretch never has two required trainers on every route.

A run goes from 87 battles to about 69 if every offer is turned down, or about 78 if every one is accepted.

### Top bar

It shows only the next four stops today. It should show everything up to the next town, so that a long stretch is visible
from its start. Encounters appear as a "?", except for somebody who is coming back (section 4), who shows their face.

## 2. Encounters

About 60% are trainers and 40% are people. They replace the random meetings on the road (30% chance
today), and the pairs who offer a double battle move into this slot. One pair still comes before the double gym.

### Trainers

They ask for a battle, and the player can say no. The screen shows:

- the trainer's picture, name and class, such as Bug Catcher Joey
- one Poke Ball for each of their Pokemon, but no levels
- the exact prize, such as a Life Orb, and the money

Rules:

- Turning it down always works, and costs the prize and the money.
- After a yes, the player can still heal, swap items and change the lead.
- Prizes are mostly held items, and get better with the size of the team. The rarity rules stay, so nothing rare comes
  before badge 2.
- Better prizes are more likely on the later routes of a stretch, when the party is worn down.

Gyms, the hideout, Victory Road, the Elite Four and the Champion can never be skipped.

### People

- Existing: move tutor, rich kid, ability expert, peddler, nurse, stone collector, veteran.
- New: a **trader**, who shows exactly what they offer and which Pokemon they want for it.
- Pure gifts become rarer than people who ask for something in return.

### Team sidebar

The team is listed down the left side of the encounter screen, as it already is in battle and on the region map. The arrow
that folds it out, which only exists in battle today, is added to both screens.

## 3. Help when the team is small

### Professor, before gym 1

The encounter at the end of route 2 is always the professor, who offers three random Pokemon to pick one from.

- They are a random draft (changed on 24 December 2026; one used to be super effective against gym 1). The weaker the player's
  first Pokemon, the likelier are strong ones, and the other way around.
- No legendaries, mythicals, Ultra Beasts or Paradox Pokemon. Pseudo-legendaries are fine, in their first form.
- The player reaches gym 1 with up to four Pokemon.
- If the starter is Magikarp or Feebas, this happens at the start of the run instead. They cannot attack before level 15, and
  the cap is 14 until gym 1.

### Bailout, from gym 2 on

If the player has three or fewer living Pokemon, party and box together, the last encounter before the town with the gym
becomes a Pokemon Breeder with the same kind of offer.

- Once per run, before any gym from gym 2 to gym 8.
- The Pokemon arrives at the level of the team, already evolved to suit it.
- It looks like any other "?" on the top bar.
- A Pokemon that is lent out (section 4) counts as living.

Dragon, Steel and Ghost stay out of gym 1 but remain possible from gym 2 on. Opponents can land critical
hits from the first battle on, as in any Pokemon game.

## 4. Encounters that pay off later

One or two per run, and only one at a time. People always keep their promise, and say roughly what the player will get.

### Lending a Pokemon

A breeder asks to borrow a Pokemon and teach it a strong move.

1. At the end of a route, the player hands over any Pokemon in the party, or says no.
2. The next routes are fought one short, since there is no town to swap in.
3. In town, the party can be filled up from the box.
4. The gym is fought without that Pokemon.
5. It comes back on arrival in town after the gym, with its new move. It goes to the box if the party is full.

- Only offered when there is another route before the next town.
- Never away for more than one gym.
- It cannot die while it is away, but the run still ends if the whole party faints.

### Egg

It takes up a party slot until it hatches, on arrival in town after the gym. It cannot go in the box, so the gym is fought
with five at most.

### Hurt Pokemon

A kid asks for Super Potions for a hurt Pokemon. Two routes later, a parent finds the player and gives a rare held item.

### Inventor

An inventor needs 2,000 to finish something. Two routes later, they give an evolution item that the player can use, or pay
back triple if there is none.

### Somebody saved from the grunt

The grunt in section 5 is robbing somebody. Beating the grunt saves them, and they turn up right before the hideout with
something that helps against that team. This comes with the required fight, so it does not count towards the one or two per run.

## 5. Evil team

### Grunt on a route

One required trainer on a route after gym 2 is a grunt of the run's evil team. They attack without asking, so there is no way to
turn them down. They use the types of the hideout, which is a clue for what to catch, and leave with a threat. It replaces a
normal trainer, and only happens once.

### Hideout, after gym 4

Four fights instead of six, against 12 Pokemon instead of 16:

grunt, admin, **full heal**, grunt, boss, full heal, legendary.

A champion does the healing, on the encounter screen, where the sidebar shows the HP going back up:

| Evil team | Champion |
| --- | --- |
| Team Rocket | Lance |
| Team Magma | Steven |
| Team Aqua | Wallace |
| Team Galactic | Cynthia |

They come back after the boss to heal the team again and point to the legendary.

## 6. Carry-over

Everything caught in the last run can start the next one with **perfect IVs and a nature that the player picks**.

- Species that are already unlocked count too, such as Charmander.
- It lasts for one run, then the new catches replace it.
- Legendaries still never carry over.
- Base stats and the moves that a Pokemon learns do not change. No egg moves.

IVs add little early and more later, compared with an average roll: about 1 point per stat at level 5, 2 at level 14, 6 to 7 at
level 42 and 9 at level 60.

This is a deliberate, temporary exception to "wider, not stronger" in `product-plan.md`. The professor's Pokemon in section 3
is a similar exception to starting with a single Pokemon.

## 7. Story beats

The intro can be longer on the very first run. After that, every scene is one text box.

- **Start:** the professor explains the rules and sees the player off.
- **Carry-over:** the professor recognizes the Pokemon and asks what it is like, which is how its nature is picked.
- **Magikarp or Feebas:** the professor offers the extra Pokemon right away.
- **Before gym 1:** the professor catches up, having heard which type the gym uses.
- **After gym 2:** the grunt attacks.
- **Hideout:** the champion steps in.

## 8. Build order

1. Varied routes, top bar, encounters with the sidebar, and the grunt
2. Professor, bailout and the shorter hideout with its champion
3. Trader, and the encounters that pay off later
4. Carry-over bonus and the intro

### Notes for whoever builds it

- Changing the shape of the plan means raising `POKELOCKE_PLAN_VERSION`. **Runs in progress then restart from the first town**;
  unlocks are kept.
- Some code assumes two routes per gym: `ROUTES_PER_GYM` and `getWildLevel` in `run-generator.ts`, and
  `getPokelockeRouteItemReward` in `route-item-rewards.ts`, which works out the badges from the route number.
- `EARLY_HELP_NODES` in `encounter-plan.ts` guarantees a big help early on. The professor takes over that job.
- `joinTeam` in `road-encounter.ts` never evolves what it adds, which the bailout needs.
- `EncounterScreen`, `duo-plan.ts` and `isOptional` already cover most of a battle that can be turned down.

### To watch while playing

- **Money:** if turning down most fights still pays for everything in the shop, the choice is not real.
- **Potions:** if the party can always be healed before a yes, there is no tension.
- **Early game:** check that the professor's Pokemon does not make gym 1 too easy.
