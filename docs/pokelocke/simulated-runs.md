<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Simulated Runs

Whole runs that nobody plays, to see how hard the game is and where runs end. Every trainer battle is fought for real, in
the battle engine, with the AI of the gym leaders on both sides.

## How to run them

```sh
POKELOCKE_SIM=a,b,c POKELOCKE_SIM_OUT=temp/real.jsonl pnpm exec vitest run test/simulation --maxWorkers=1
python3 scripts/pokelocke/summarize_runs.py temp/real.jsonl
```

`POKELOCKE_SIM` lists the seeds. A seed always gives the same run. Add `POKELOCKE_SIM_MERCY=1` for the second mode:

- **Real**: the fallen are gone, and the run ends with the first loss. Shows how far one gets.
- **Mercy**: whoever falls is back after the battle, and the run goes on after a loss. Shows how hard each battle is for a
  team that is up to it, and is the only way to see much of the late game.

A regular test run skips all of this. Real runs take 2 seconds each, those with mercy about 10. Stay at two at a time.

## How the simulated player plays

- In battle like a careful gym leader without a playstyle, who never guesses switches.
- In every town it heals, trains everybody to the cap for free, evolves whoever can, picks moves for coverage, takes the
  strongest six with an eye on the type of the next gym, and buys potions, evolution items and held items.
- Between other battles it uses medicine, and puts whoever is healthiest in front.
- Routes are picked at random. Wild battles are skipped: 80% end with a catch, and cost nothing but Poke Balls.
- It takes the Pokemon that the professor and the breeder offer, whichever is best against the next gym.
- It meets nobody else on the road, and never uses battle powers, TMs or Choice items. It has no town upgrades from
  earlier runs. All of that makes it weaker than a good player.
- It knows the real stats of the opponents, which makes it a little stronger.

So the numbers are not what a person would get. They are good for comparing battles with each other, and for comparing the
game before and after a change.

## Results of 2026-12-24

Real, 100 runs:

```text
100 runs, 1732 fights, 0 stuck

Fight                    Fights  Won %  Lost Pokemon  Turns  Party
Rival 1                     100    100          0.00    3.5    1.0
Routes with 0 badges        199     97          0.16    4.6    2.2
Gym 1 trainers              188    100          0.01    2.9    3.5
Gym 1 leader                 94     91          0.67    6.5    3.5
Routes with 1 badges        137     98          0.11    4.8    3.9
Gym 2 trainers              166    100          0.04    3.2    4.4
Gym 2 leader                 83     99          0.86    9.4    4.4
Routes with 2 badges        171     96          0.21    5.2    4.6
Gym 3 trainers              152     99          0.16    5.0    4.7
Gym 3 leader                 75     73          1.52   10.3    4.5
Routes with 3 badges         46     96          0.24    5.3    4.9
Rival 2                      53     87          1.49   11.5    5.1
Gym 4 trainers               90     97          0.34    5.0    4.8
Gym 4 leader                 43     58          2.14    9.7    4.4
Routes with 4 badges         18     83          0.78    6.6    4.5
Hideout, others              70     93          0.44    6.3    4.1
Hideout boss                 20     45          2.40   10.8    3.8
Gym 5 trainers               12    100          0.33    5.7    5.3
Gym 5 leader                  6     67          3.67   12.2    4.8
Routes with 5 badges          6     50          1.83    8.2    3.7
Gym 6 trainers                2    100          0.00    6.5    4.0
Gym 6 leader                  1      0          4.00    4.0    4.0

Runs that got at least this many badges:
  0: 100
  1: 86
  2: 82
  3: 55
  4: 25
  5: 4
  6: 0
  7: 0
  8: 0
```

With mercy, 40 runs:

```text
40 runs, 2163 fights, 0 stuck

Fight                    Fights  Won %  Lost Pokemon  Turns  Party
Rival 1                      40    100          0.00    3.2    1.0
Routes with 0 badges         80     98          0.14    4.5    2.2
Gym 1 trainers               80    100          0.03    3.0    3.6
Gym 1 leader                 40     95          0.78    7.0    3.6
Routes with 1 badges         66    100          0.08    4.9    4.4
Gym 2 trainers               80    100          0.06    3.7    4.8
Gym 2 leader                 40    100          0.75    9.4    4.8
Routes with 2 badges         83    100          0.11    5.0    5.6
Gym 3 trainers               80    100          0.09    5.0    5.7
Gym 3 leader                 40     88          1.93   13.4    5.7
Routes with 3 badges         45    100          0.20    5.5    5.7
Rival 2                      40     92          1.23   10.6    5.9
Gym 4 trainers               80    100          0.19    4.7    5.9
Gym 4 leader                 40     98          1.75    9.3    5.9
Routes with 4 badges         98    100          0.34    7.0    6.0
Hideout, others             120     99          0.41    6.5    5.9
Hideout boss                 40     92          2.30   14.9    5.9
Gym 5 trainers               80    100          0.16    4.8    6.0
Gym 5 leader                 40     90          2.77   12.7    6.0
Routes with 5 badges         74    100          0.86    8.3    6.0
Gym 6 trainers               80    100          0.34    6.1    6.0
Gym 6 leader                 40     88          2.55   10.8    6.0
Routes with 6 badges         80    100          0.85    8.7    6.0
Gym 7 trainers               80    100          0.46    6.3    6.0
Gym 7 leader                 40     72          3.42   17.2    6.0
Routes with 7 badges         77    100          1.03    7.9    6.0
Gym 8 trainers               80    100          0.60    6.1    6.0
Gym 8 leader                 40     70          3.60   15.5    6.0
Victory Road trainers       120    100          1.48   11.5    6.0
Rival 3                      40     35          5.17   16.9    6.0
Elite Four 1                 40     95          2.05   10.7    6.0
Elite Four 2                 40     75          2.85   10.9    6.0
Elite Four 3                 40     78          3.73   15.1    6.0
Elite Four 4                 40     68          4.33   16.4    6.0
Champion                     40     32          5.12   17.6    6.0
```

What stands out:

- **Nobody finishes**, but the start is fine. 86 of 100 runs get a badge, 55 get three, 25 get four, 4 get five and none gets six.
- **The middle wears the team down.** The leaders of gyms 3 and 4 end 20 and 18 runs, and the boss of the hideout 11. With a full
  team, the bot beats the same three 88%, 98% and 92% of the time, so it is the losses on the way that count.
- **Leaders decide it, not the trainers before them.** With a full team, those are beaten almost every time.
- **The end is steep.** Even with a full team of six, the last rival is beaten 35% of the time and the Champion 32%.

### Compared with earlier versions

The same seeds were run three times. With 40 runs, a single battle can be off by 15 points either way.

| | Badge 1 | Badge 2 | Badge 3 | Badge 4 |
| --- | --- | --- | --- | --- |
| Before bosses misjudged damage, with some wrong moves in their sets | 64 | 50 | 24 | 9 |
| After both were changed, along with hazards and bait | 67 | 47 | 27 | 11 |
| The bot also takes the Pokemon that it is offered | 86 | 82 | 55 | 25 |

The first two rows made the first gym look like a wall, because the bot got there with 2.5 Pokemon instead of 3.5. The Champion's
whole team also holds items since the last row, up from four of them.

### With the professor's draft, and bosses that look ahead

These are 80 of the same seeds, on 2026-12-25. The professor's draft of three no longer guarantees somebody who is good against gym 1.
Since then, bosses play the next turns out before they heal, set hazards or bring the weather. So does the bot.

| Runs of 80 that got at least | Badge 1 | Badge 2 | Badge 3 | Badge 4 |
| --- | --- | --- | --- | --- |
| With the draft | 64 | 58 | 35 | 22 |
| With bosses that look ahead, too | 66 | 58 | 36 | 18 |

With mercy, and a bot that does not look ahead, bosses in single battles win 20.5% of 1280 fights, up from 18.2%. They take 51% of
the good chances to set the first hazard (32% before), and weather teams get their weather in 86% of their fights (64% before). Bosses in
double battles win only 1% to 2% of theirs.

The bot never sends in bait and does not read the hints, so it cannot tell what those do for a person.

## Gym 2, measured on 2026-12-25

A friend who played alone found gym 2 far too easy. These are 80 seeds with mercy, up to the leader of gym 2. The user picked levels
20, 20 and 21 (`GYM_LEADER_LEVEL_GAPS`). The others were only tried out.

| Leader of gym 2 | Won | Pokemon lost | Won without losing any |
| --- | --- | --- | --- |
| Before: 3 Pokemon at levels 19, 19 and 21, one item | 99% | 0.88 | 50% |
| Two items, and two Pokemon for each trainer in the gym | 98% | 0.90 | 48% |
| **Now: 3 Pokemon at levels 20, 20 and 21** | 90% | 1.19 | 42% |
| 3 Pokemon at levels 20, 21 and 21 | 88% | 1.36 | 38% |
| 4 Pokemon at levels 19, 19, 20 and 21 | 89% | 1.59 | 29% |
| 4 Pokemon, two items, and two Pokemon for each trainer | 84% | 1.73 | 30% |

For comparison, the leader of gym 3 is beaten 95% of the time, at a cost of 1.57 Pokemon, over 60 seeds. With 80 runs, the number of
Pokemon lost can be off by about 0.3.

## The curve to aim for

The user wants the early game to be hard, the middle to get a bit easier, and the end to be hard again, "because losing at mid game is the
worst". Gym 1 stays as it is, so that it does not come down to luck with the first Pokemon. Judge every change against this.

### The release of 2026-12-25

It has gym 2 at levels 20, 20 and 21, about 5% fewer items, later Hyper Potions, bosses that look ahead, and towns with limited stock.
The same seeds were run with the version before it. With mercy, 82 runs before and 70 after:

| Fight | Won before | Won after | Pokemon lost before | after |
| --- | --- | --- | --- | --- |
| Gym 1 leader | 94% | 93% | 0.74 | 0.76 |
| Gym 2 leader | 94% | 93% | 1.01 | 1.41 |
| Gym 3 leader | 89% | 87% | 1.65 | 1.87 |
| Gym 4 leader | 96% | 94% | 1.62 | 1.71 |
| Hideout boss | 94% | 90% | 2.42 | 2.38 |
| Gym 5 leader | 93% | 91% | 1.99 | 2.03 |
| Gym 6 leader | 95% | 97% | 2.22 | 2.06 |
| Rival 3 | 39% | 28% | 4.92 | 5.37 |

Without mercy, 100 runs each:

| Runs that got at least | Badge 1 | Badge 2 | Badge 3 | Badge 4 | Badge 5 |
| --- | --- | --- | --- | --- | --- |
| Before | 85 | 74 | 50 | 27 | 3 |
| After | 84 | 67 | 49 | 27 | 1 |

Gym 2 costs more, and the middle is about the same as before. It is not easier yet: of the runs with three badges, almost half end before
the fourth, and nearly all of the rest in or soon after the hideout. A single percentage can be off by 5 to 10 points.
