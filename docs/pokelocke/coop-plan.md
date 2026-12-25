<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Co-op Plan

Started on 2026-12-24. **Agreed** points come from the user. Everything marked *(proposal)* still needs a yes.

## 1. The idea

Two friends do one run together. *(Agreed:)* each has 3 party slots, every battle is a double battle, catches are separate, and
resources add up to about what one player gets alone. Towns let them trade.

The danger is that it feels like one player's run with two mice. Splitting money and passing items around does not fix that.
Three things do:

1. **They share the battles**, so that a mistake costs your friend something.
2. **They decide at the same time**, each about something of their own, instead of taking turns with one decision.
3. **They need each other**: neither can have everything, and each has what the other one lacks.

## 2. No linked Pokemon

*(Agreed on 2026-12-24:)* Pokemon are **not** linked in pairs ("Soul Link"). The user finds that too harsh. If a Pokemon faints,
only its owner loses it. The pressure has to come from the battles, the encounters and the choices below.

## 3. Battles

- *(Agreed)* Double, except for the singles below. Each player commands their own Pokemon, both at the same time, and the turn begins when both are done.
- Both see everything about the two teams: moves, HP and items. What the friend has picked so far is shown, so that Earthquake
  next to their Pokemon is a mistake and not an accident *(proposal)*.
- Each player only switches in their own Pokemon. If somebody has nobody left, the other one fills both places.
- Trainers send out two at a time. Teams with one Pokemon get a second one. The total number of opposing Pokemon grows less than
  double, because a double battle already hits harder *(proposal, needs a playtest)*.
- **Singles** *(the user's idea, 2026-12-24)*: some people on the road challenge each player to their own single battle, which
  they have to win with only their own 3 Pokemon. A team therefore has to work both side by side and alone.
- No timer.

## 4. Catching

- *(Agreed on 2026-12-24)* Every route gives **each** player their own encounter and their own catch, so two per route. The user's
  reason: doubles with 3 Pokemon each lose more of them, because opponents can gang up and there are few safe switches. A route
  with one shared wild Pokemon was proposed and rejected.
- *(Proposal)* Both wild Pokemon appear at once. Each player throws balls at their own, and can help to weaken the other. A
  missed catch only costs the player who missed it.

## 5. Splitting what they find *(proposal)*

One decision that both make at once, instead of one item that somebody has to pocket:

- After a route there are **two different rewards** on the table: an item and money, or two smaller items. Each player takes one.
  Together they are worth what one player gets alone.
- Both click at the same time. If they want the same one, neither gets it until they agree.
- *(Agreed on 2026-12-24)* Each has their own purse, and they can send each other money. Trainers pay both, half each, and so does
  whatever they are given on the road. Each has their own bag as well, and what they sell is their own money. The friend begins
  with as many balls as the other player, and the rest of the first supplies is split.
- *(The user's idea, 2026-12-24)* **Sharing what they found:** everything goes on a pile, and a screen lets each of them click what
  they want. Both see the other one's picks right away, and both have to confirm. They cannot while both want the same thing.
  What nobody clicked goes to whoever got less. *My choice:* the screen comes at the end of each stretch of road or gym instead of
  after every battle, so that there is a choice to make without giving out more than a run alone would. Whoever wins a battle
  alone, or opens a chest alone, keeps what was in it.
- Between battles, the friend can use their own medicine, on both teams, and change held items.

## 6. Encounters on the road

*(Agreed on 2026-12-24:)* a **mix of joint and separate encounters** in the same run.

- **Joint:** both stand in front of the same person. Most battles are joint. *(Proposal)* So are offers that need both: each
  gives something up, or both have to say yes.
- **Separate:** each player fights their own single battle (section 3), or meets a different person at the same time. *(Proposal)* Each sees only their own offer and can tell
  the friend about it. Some offers are about the friend: "I heal your team, or your friend's."

*(Proposal, after the user asked on 2026-12-24 how this can hold meaningful choices.)* Talking only matters if each player knows
something that the other does not, and if a choice changes something for the other.

- **"Stick together or split up?"** *(Agreed on 2026-12-24.)* Some "?" encounters ask both players, not all of them. Splitting up
  sometimes means a single battle each, and sometimes a reward each. **Both options have to be good ones**: neither may be the
  obvious pick, whatever shape the teams are in. Together, both pick one of two great items, which are always rarer than what there
  is for those who split up. Split up, there are two lesser ones, one for each. Both answer at the same time; if they disagree
  three times, a coin decides. *Built for the two trainers and for the treasure hunter.*
- **Everybody else on the road** *(built on 2026-12-24)*: the friend reads along and has a say.
  - What is for both is settled together: gifts, whom to teach, whether to accept a challenge or do a favor. If they never agree, a
    coin decides about gifts and challenges, and favors are declined.
  - What is about one Pokemon is up to its owner: which move or ability, and whether to trade it away.
  - The professor and the breeder have a Pokemon for each of them, out of three different ones each.
  - The peddler sells to both at once, each with their own money. If both want the same thing, they have to talk about it.
  - The inventor is paid half by each, and the money comes back in halves. Nobody offers an egg yet: it would have to be settled
    whose place it takes up.
- **Offers that cross over:** something for yourself, or something better for the friend. Choosing well means asking how they are.
- **Finds that suit the other player**, such as a Water Stone for whoever does not have the Eevee.

## 7. Towns

- Both walk around town at the same time. They leave when both are ready.
- *(Agreed)* **Trading:** money, items and Pokemon. Both see the table, and both have to confirm.
- *(Agreed on 2026-12-24)* The shop has one shared stock: one of everything except for balls and medicine. If your friend buys the
  only Focus Sash, it is gone.

## 8. How a run ends *(proposal)*

Both players keep what the run brings, in their own browsers: everything that either of them caught can be a starter, and a
win unlocks shinies, a hidden ability and achievements for both (`coop/spoils.ts`). Whoever takes the friend's place later
gets all of it as well. Upgrades for towns stay with whoever runs the game.

The run goes on as long as either of them has a Pokemon. Whoever has nobody left leaves
both places in battle to the friend, until they catch or are given a Pokemon.

## 9. How it works

As in PvP (`pvp-plan.md`, section 8): one browser runs the game and owns the save, the other one shows it and sends choices back.
The rooms, the relay, the animations and the choices are the same code.

## 10. Build order

1. Two people in one double battle, each with their own Pokemon (**built** on 2026-12-24)
2. A whole run of double battles: teams for trainers, wild Pokemon for both (**built** on 2026-12-24: a starter each, a wild
   Pokemon and a catch each, 3 places each, a second Pokemon for lone opponents. Legendary Pokemon come alone, and either
   player can catch them. Level-ups are still up to whoever runs the game)
3. Party and box for two (**built** on 2026-12-24: while whoever runs the game is in town, the friend has menus of their own for
   their team, box, held items and moves, and says when they are ready. Each looks after their own Pokemon only; while the friend
   is away, everything waits for them. The friend's team trains to the level cap on arrival and before leaving, because
   training interrupts the visit. The bag was still shared)
4. Towns for two (**built** on 2026-12-24: a purse each, a shared shop, trades and presents of Pokemon, and sending
   money and items)
5. Rewards, joint and separate encounters (the people on the road, a bag each and sharing what they found are **built**; crossing
   offers and finds that suit the other player are not)
6. Balance
