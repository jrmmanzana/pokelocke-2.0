<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# PvP Plan

Design discussed on 2026-12-23. Not built yet. Build `competitive-sets-plan.md` first. Points marked *(proposal)* were
suggested but not explicitly agreed.

## 1. The idea

One friend is the **main player** and does a normal run. The other is the **boss player** and plays every opposing trainer,
from the first route to the Champion.

The boss player does not have to win a gym. **Every Pokemon the main player loses is a win**, because it is gone for good.
Knockouts earn nothing extra, as that would snowball. Friends can swap roles and compare runs, but the game does not track that.

## 2. What the boss player does

| When | One job |
| --- | --- |
| Trainer battles | Play the trainer. Route and gym trainers have fixed teams |
| Grass | Pick 1 of 3 for the next gym |
| Town right after a gym | Pick 1 of 3 for the Champion's team |
| Town before a gym | Up to 2 edits, and choose the lead |
| Last town before the Elite Four | Finish the Champion's team |

The Elite Four have ready-made teams with no edits, so that there are not five teams to fix at once.

### Gym draft

- Options are of the gym's type and suit its level. One of the picks is the ace, which gets a competitive set. The others
  get standard gym sets.
- Whatever is not picked is gone.
- Slots that never got a draft are filled by the game.
- The hideout and Victory Road have fixed teams *(proposal)*.

### Champion draft

- 8 gyms give 8 Pokemon. In the last town, the boss player chooses 6 of them, the lead and a few edits. There is no town
  between the Elite Four and the Champion.
- Options are weighted as in section 5 of the sets plan, and the weights change after every pick.
- The 3 options have different types and similar strength, so none is the obvious pick.

### Edits

Every Pokemon starts with a decent, complete set, so a boss player who never edits still has a good team. An edit is a click
on a move, then a choice of 3 replacements that suit the Pokemon and its level.

## 3. What each player knows

- The boss player only knows what they have seen in battle: Pokemon, moves, and abilities and items that were revealed.
  A notebook keeps track of it, and can be opened at any time.
- During grass, they are told whether something was caught, and where, but not what it is.
- The main player does not see the drafts or edits. They get the same information about the next boss as today.
- Hiding a Pokemon until the gym is a real strategy, and so is boxing one that the boss player has prepared for.

## 4. Countdowns

The main player's pace is the boss player's clock. Rushing is allowed, and costs the main player their own preparation.

- There is no countdown while the main player is still busy.
- Once they are done, the boss player sees "They caught something! 10 seconds to pick."
- The minimums are **10 seconds** for a draft pick, **30** for gym preparation and **60** for the last town *(proposal)*.
  Keep them easy to change.
- The main player can carry on during the countdown, and only waits if they reach the next battle first.
- Nothing is picked at random. At zero, the highlighted option counts, and one is highlighted from the start. Finished
  edits are kept.
- Confirming early ends the countdown.
- **Battles have no timer.**

## 5. Cheap knockouts

- **At most 2 Pokemon per run** know Explosion, Destiny Bond or another move that faints its user to take one of the
  player's. The game decides which. Never two in one battle, and never before gym 4 *(proposal)*.
- They are never an option in an edit or a draft. All other opponents lose such moves, ordinary trainers included.
- The town warns that somebody on the team might blow up, but not who *(proposal)*.
- No one-hit knockout moves, as today.
- No Perish Song together with a way to trap *(proposal)*.

Today such moves are only blocked before badge 3 (`rules/fair-moves.ts`). The same cap would suit the normal game *(proposal)*.

## 6. Boss player's screens

One decision at a time, one click each. A draft is three big cards with the Pokemon, moves, ability and item, and the team so
far along the bottom. No explanation of why a Pokemon is useful.

The two drafts must never be confused, and are never on screen together:

| | Gym | Champion |
| --- | --- | --- |
| When | Grass | Town, right after a gym |
| Title | "Gym 3: Water team" | "Your Champion team: pick 3 of 8" |
| Look | The gym's type color | Its own, such as black and gold |
| Reminder | "Used in the next gym" | "Saved for the final battle" |

## 7. Going online

The live site is only static files, and nothing in the game talks to another browser yet. This is the biggest unknown, so
**try it before building any draft screens.**

Suggested approach *(proposal)*:

- A room with a short code to share. A small relay passes messages between the two browsers. It needs hosting besides the
  static site. Vercel Functions support WebSockets, so try that first.
- The main player's browser owns the run and its save.
- At the start of each battle, it sends the boss player everything needed to show that battle. Both browsers then play it
  from the same seed and exchange commands. After each turn they compare a checksum, and the main player's state wins if
  they differ.
- The boss player's commands go where the AI's do today: `src/phases/enemy-command-phase.ts`, plus the choice of who comes in
  after a knockout.
- If somebody disconnects, the run pauses, and they can rejoin. The AI can take over if the boss player is gone for good.

To find out in the trial:

- Whether two browsers stay in step. A few places use `Math.random()`, and animation speed must not matter.
- How the boss player sees the battle. Their own side at the bottom is best, but the game assumes that the player is there.
  Start unflipped if flipping is too much work.
- That the boss player's screen never shows hidden information, such as the main player's party. The data itself will be in
  their browser, which is fine among friends.

## 8. Build order

1. Trial: two browsers, one trainer battle, a human on each side
2. Rooms, rejoining and the AI taking over
3. A whole run with the boss player and no drafts
4. Notebook and hidden information
5. Gym draft, edits and countdowns
6. Champion draft
7. The cap on cheap knockouts

## 9. Open questions

- Does the main player need extra help, such as one more catch per badge, against a human? Playtest first.
- Should a hint about the Champion's ace appear after gym 4?
- What does the boss player do during the legendary encounter and meetings with people on the road?

Co-op is a separate idea, and has not been designed yet.
