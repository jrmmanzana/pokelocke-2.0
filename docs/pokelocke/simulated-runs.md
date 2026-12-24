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

With corrected competitive sets, bosses that misjudge damage and fall for bait, and no hazards before gym 5.

Real, 100 runs:

```text
100 runs, 1241 fights, 0 stuck

Fight                    Fights  Won %  Lost Pokemon  Turns  Party
Rival 1                     100    100          0.00    3.5    1.0
Routes with 0 badges        199     97          0.16    4.6    2.2
Gym 1 trainers              187     99          0.04    3.4    2.5
Gym 1 leader                 92     73          1.01    7.5    2.5
Routes with 1 badges        102     95          0.14    5.2    3.0
Gym 2 trainers              124     98          0.07    3.3    3.1
Gym 2 leader                 60     78          1.12    8.8    3.1
Routes with 2 badges         98     94          0.37    5.9    3.7
Gym 3 trainers               79     94          0.25    5.1    3.9
Gym 3 leader                 36     75          1.36   10.1    3.8
Routes with 3 badges         24     92          0.42    6.0    4.4
Rival 2                      25     84          1.20   10.6    4.5
Gym 4 trainers               41     93          0.39    5.1    4.1
Gym 4 leader                 18     61          1.78    9.5    3.9
Routes with 4 badges          7     86          0.57    8.0    5.1
Hideout, others              29     86          0.76    6.0    3.4
Hideout boss                  7     43          1.29    8.0    2.9
Gym 5 trainers                4    100          0.25    5.5    5.8
Gym 5 leader                  2    100          3.00   10.5    5.5
Routes with 5 badges          5    100          1.80   10.0    3.8
Gym 6 trainers                2      0          1.00    3.0    1.0

Runs that got at least this many badges:
  0: 100
  1: 67
  2: 47
  3: 27
  4: 11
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
Gym 1 leader                 40     72          1.10    7.5    2.6
Routes with 1 badges         66     97          0.11    5.2    3.4
Gym 2 trainers               80    100          0.06    3.6    3.7
Gym 2 leader                 40     82          1.27    9.6    3.7
Routes with 2 badges         83    100          0.14    5.4    4.8
Gym 3 trainers               80    100          0.09    5.0    5.0
Gym 3 leader                 40     78          2.23   12.8    5.0
Routes with 3 badges         45     98          0.27    5.3    5.3
Rival 2                      40     88          1.50   11.4    5.6
Gym 4 trainers               80    100          0.23    4.7    5.6
Gym 4 leader                 40     92          1.65    9.2    5.6
Routes with 4 badges         98    100          0.46    7.5    5.9
Hideout, others             120     99          0.42    6.3    5.6
Hideout boss                 40     90          2.45   14.8    5.6
Gym 5 trainers               80    100          0.19    4.8    6.0
Gym 5 leader                 40     92          2.33   13.0    6.0
Routes with 5 badges         74    100          0.84    8.1    6.0
Gym 6 trainers               80    100          0.39    6.4    6.0
Gym 6 leader                 40     90          2.55   10.6    6.0
Routes with 6 badges         80    100          0.95    8.9    6.0
Gym 7 trainers               80    100          0.47    6.3    6.0
Gym 7 leader                 40     68          3.67   17.0    6.0
Routes with 7 badges         77    100          1.13    8.0    6.0
Gym 8 trainers               80    100          0.59    6.0    6.0
Gym 8 leader                 40     68          3.67   16.0    6.0
Victory Road trainers       120     99          1.54   11.2    6.0
Rival 3                      40     20          5.53   16.6    6.0
Elite Four 1                 40     95          2.35   11.0    6.0
Elite Four 2                 40     78          3.05   11.3    6.0
Elite Four 3                 40     68          4.00   14.3    6.0
Elite Four 4                 40     82          3.90   16.2    6.0
Champion                     40     32          5.12   17.9    6.0
```

What stands out:

- **Nobody finishes.** 33 of 100 runs end before the first badge, 47 get two, 11 get four, and none gets six.
- **Leaders decide it, not the trainers before them.** With a full team, trainers on routes and in gyms are beaten almost
  every time.
- **The first leader is a wall.** It ends 25 runs, against 2 or 3 Pokemon.
- **The end is steep.** Even with a full team of six, the eighth leader is beaten 68% of the time, the last rival 20% and
  the Champion 32%.

### Compared with the version before

The same seeds were also run before those changes, with sets that had some wrong moves. Overall, nothing changed that is
clearly more than chance: 67 instead of 64 runs got a badge, 11 instead of 9 got four. With 40 runs, a single battle can be off by 15
points either way. The last rival went from 40% to 20% and the seventh leader from 80% to 68%, the fifth leader from 80% to 92%
and the last of the Elite Four from 68% to 82%.

The changes came together, so this does not tell what each of them did. It also cannot tell what they do for a person: the
simulated player never sends in bait, never uses Choice items and does not read the hints.
