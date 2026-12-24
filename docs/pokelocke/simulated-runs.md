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
- It never meets people on the road, and never uses battle powers, TMs or Choice items. It has no town upgrades from
  earlier runs. All of that makes it weaker than a good player.
- It knows the real stats of the opponents, which makes it a little stronger.

So the numbers are not what a person would get. They are good for comparing battles with each other, and for comparing the
game before and after a change.

## Results of 2026-12-24

Real, 100 runs:

```text
100 runs, 1222 fights, 0 stuck

Fight                    Fights  Won %  Lost Pokemon  Turns  Party
Rival 1                     100    100          0.00    3.5    1.0
Routes with 0 badges        199     97          0.16    4.6    2.2
Gym 1 trainers              187     99          0.04    3.4    2.5
Gym 1 leader                 92     70          0.95    7.1    2.5
Routes with 1 badges         98     97          0.17    5.3    3.2
Gym 2 trainers              121     98          0.08    3.4    3.2
Gym 2 leader                 58     86          0.97    9.1    3.2
Routes with 2 badges        103     93          0.33    5.7    3.8
Gym 3 trainers               83     93          0.33    5.1    3.9
Gym 3 leader                 37     65          1.54   10.7    3.8
Routes with 3 badges         20    100          0.05    5.3    4.2
Rival 2                      24     83          1.62   12.0    4.8
Gym 4 trainers               38     89          0.45    5.2    4.0
Gym 4 leader                 16     56          2.06    9.8    4.0
Routes with 4 badges          5    100          0.20    8.6    5.4
Hideout, others              22     82          0.86    6.3    3.4
Hideout boss                  5     40          1.60    9.2    2.8
Gym 5 trainers                4    100          0.25    5.2    5.8
Gym 5 leader                  2    100          1.00    9.5    5.5
Routes with 5 badges          5    100          1.60    8.8    4.6
Gym 6 trainers                3     33          1.67    6.3    2.7

Runs that got at least this many badges:
  0: 100
  1: 64
  2: 50
  3: 24
  4: 9
  5: 2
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
Gym 1 trainers               80     99          0.03    3.5    2.6
Gym 1 leader                 40     72          1.00    7.3    2.6
Routes with 1 badges         66     98          0.08    5.2    3.4
Gym 2 trainers               80    100          0.06    3.6    3.7
Gym 2 leader                 40     90          1.05    9.6    3.7
Routes with 2 badges         83    100          0.17    5.4    4.8
Gym 3 trainers               80    100          0.09    5.0    5.0
Gym 3 leader                 40     82          2.42   13.1    5.0
Routes with 3 badges         45     98          0.27    5.3    5.3
Rival 2                      40     90          1.32   11.3    5.6
Gym 4 trainers               80    100          0.20    4.7    5.6
Gym 4 leader                 40     90          1.55    8.8    5.6
Routes with 4 badges         98    100          0.47    7.4    5.9
Hideout, others             120     99          0.42    6.4    5.6
Hideout boss                 40     90          2.25   14.5    5.6
Gym 5 trainers               80    100          0.15    4.7    6.0
Gym 5 leader                 40     80          2.77   12.6    6.0
Routes with 5 badges         74    100          0.82    8.1    6.0
Gym 6 trainers               80    100          0.41    6.4    6.0
Gym 6 leader                 40     90          2.70   10.6    6.0
Routes with 6 badges         80    100          0.91    8.7    6.0
Gym 7 trainers               80    100          0.46    6.2    6.0
Gym 7 leader                 40     80          3.27   16.9    6.0
Routes with 7 badges         77    100          1.14    7.9    6.0
Gym 8 trainers               80    100          0.59    6.0    6.0
Gym 8 leader                 40     62          3.90   16.0    6.0
Victory Road trainers       120     99          1.48   11.1    6.0
Rival 3                      40     40          5.17   17.4    6.0
Elite Four 1                 40     90          2.27   10.8    6.0
Elite Four 2                 40     80          2.67   10.4    6.0
Elite Four 3                 40     68          3.77   14.0    6.0
Elite Four 4                 40     68          3.92   16.0    6.0
Champion                     40     42          4.83   19.4    6.0

```

What stands out:

- **Nobody finishes.** 36 of 100 runs end before the first badge, half get two, 9 get four, and none gets six.
- **Leaders decide it, not the trainers before them.** With a full team, trainers on routes and in gyms are beaten 98% of
  the time or more.
- **The first leader is a wall.** It ends 28 runs, against 2 or 3 Pokemon.
- **Losses are not made up for.** 92 of the 100 runs end with 3 Pokemon or fewer at the start of the last battle. Against
  the third leader, a party of 4 or more won 19 of 20, and a smaller one 5 of 17.
- **The end is steep.** Even with a full team of six, the eighth leader is beaten 62% of the time, the last rival 40% and
  the Champion 42%.
- The simulated player still had a lot of money left at the end, 38000 to 52000 in the four runs that were checked.
