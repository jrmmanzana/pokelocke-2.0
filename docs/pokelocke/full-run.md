# Pokelocke Full Run

How the full run is built, for anyone changing it. The design itself lives in `product-plan.md`.

## Flow

Every way a battle can end leads to `NewBattlePhase`. In Pokelocke it hands over to `PokelockeTransitionPhase`, which:

1. settles the last battle (used-up held items, deaths, route item, badge, town upgrade), and lets a champion heal the
   party in the hideout
2. ends the run after the Champion
3. meets whoever waits at the end of a route
4. opens town if one is due, after an egg has hatched or a borrowed Pokemon has come back
5. shows the region map to pick the next place at the start of a route, or commits to a gym
6. opens the field kit (party, healing items and held items side by side) when there is no town in between, since items cannot be used in battle
7. starts the next battle

## Where Things Live

| Path | Purpose |
| --- | --- |
| `src/pokelocke/run/run-generator.ts` | Builds the whole run from its seed: nodes, trainers, levels |
| `src/pokelocke/run/route-plan.ts` | How long each stretch of routes is, how many trainers each route has and who waits at the end |
| `src/pokelocke/run/resume.ts` | Moves a run from an older version to a new plan, without losing its place |
| `src/pokelocke/run/region.ts` | The island of a run: which place goes where, and which ones touch |
| `src/pokelocke/run/run-progress.ts` | Which battle is next, badges, town visits |
| `src/pokelocke/run/battle-setup.ts` | Turns a planned battle into real enemies |
| `src/pokelocke/content/` | Level caps, gym leaders, biomes, route items, species strength limits |
| `src/pokelocke/town/` | Shop stock, TMs, upgrades |
| `src/pokelocke/town/*-visit.ts` | What each place in town does |
| `src/pokelocke/encounters/` | Whoever waits at the end of a route: people (`encounter-plan.ts` for who and when, `encounter-gifts.ts` for what they offer, `road-encounter.ts` for how it goes, `trader.ts`), battles that can be turned down (`battle-offers.ts`, `battle-offer-encounter.ts`), favors that pay off later (`favors.ts`), the professor, breeder and champion (`helpers.ts`), the grunt (`ambush.ts`) and the start of a run (`intro.ts`) |
| `src/pokelocke/items/evolution-items.ts` | Who can use which evolution item |
| `src/pokelocke/rules/legacy-starters.ts` | The starter list and what carries over from the last run |
| `src/pokelocke/rules/achievements.ts` | The goals for starters that are never in the wild |
| `src/pokelocke/rules/unlocks.ts` | What catches and wins bring: starters, shinies, hidden abilities and achievements |
| `src/pokelocke/rules/move-pool.ts` | Which moves can be swapped in |
| `src/pokelocke/ui/` | The screens: town, region map (`route-screen.ts`, with the island drawn by `region-map.ts`), bag and mart (`list-screen.ts`), box, moves, starters, and the party (`team-screen.ts`, for switching in battle), a Pokemon's summary (`summary-screen.ts`) and the bag between battles (`field-kit-screen.ts`) |
| `src/pokelocke/assets/` | Logo and town art and the pictures on the region map, drawn by `scripts/pokelocke/generate_art.py` |
| `src/pokelocke/assets/ui-skin.png` | Windows, HP boxes, type badges and battle buttons that replace the engine's own (`applySkin`), drawn by `scripts/pokelocke/generate_skin.py` |
| `src/phases/pokelocke-*.ts` | Everything the player sees between battles |

## Changing Balance

Level caps are in `gym-plan.ts`. Trainer levels, team sizes and strength limits are set per node in `run-generator.ts`.
Changing the shape of the generated plan requires raising `POKELOCKE_PLAN_VERSION`; saves with an older plan
then get a new one from the same seed and go on from the same place in it (`run/resume.ts`), with everything they own.

Opponents get nastier in step with what the player can own: `enemy-items.ts` decides what they hold, `minTotal` keeps
weak species out of late teams, leaders from gym 5 on Terastallize their ace, and bosses always pick the move they
forecast to be best (`run/boss-moves.ts`). Other trainers sometimes settle for a second-best one. The town tells the player about the next boss, so that none of this comes out of nowhere.

Bosses do not know IVs or natures, so they work through every possible one (`run/battle-odds.ts`) to get the chance of
fainting, of knocking out and of moving first. Before each move, `pickSwitch` weighs staying (damage dealt, HP at risk,
and the free entry after a sacrifice) against switching (the hit on the way in, and how the newcomer does afterwards).
Close calls are random. Only a newcomer that can take the hit is considered. Each boss has a temper, bold, balanced
or careful, that follows from its type (`getBossTemper`) and decides how much its own HP counts. Bosses never switch twice in a row.

Bosses remember every move a Pokemon has used in the battle, even after it switches out (`waveData.movesShown`).

Opponents never cheat. Every decision they take runs inside `withVisibleInfo` (`run/visible-info.ts`), which hides what a
human opponent could not know: exact stats, held items, unrevealed abilities, moves not used yet and the action the player
just picked. They never look at the rest of the player's party.

### Competitive sets

The aces of gym leaders, the Elite Four and the Champion get real sets from Pokemon Showdown's Random Battles
(`content/competitive-sets.ts`), with moves, ability and nature. They are chosen when the battle starts (`run/battle-setup.ts`),
always the same for a run. A move has to be allowed at the level (`rules/move-levels.ts`); one that is too early is swapped for a
weaker one of its type. A Pokemon without a set that suits its level keeps its generated moves. That is nearly everybody at gym
1, under half at gym 4 and hardly anybody from gym 6 on. Support sets only go to bosses whose playstyle asks for them.

`scripts/pokelocke/import-competitive-sets.js` makes `data/competitive-sets.json` from a pinned version of Showdown.
`COVERAGE_REPORT=1 pnpm test:silent test/tests/pokelocke/competitive-sets.test.ts` counts who has a set at every gym.

### Reading the player

In single battles, bosses also guess whether the player is about to switch (`run/mind-games.ts`). They put themselves in the
player's place: does the Pokemon in front faint if it stays, could it win the exchange, and is there anybody who can take the hit?
Every move is then valued twice, against whoever stays (with the danger of being knocked out in return) and against whoever may come
in, and the two are weighed by the likelihood of a switch.

What a boss makes of the guess depends on its type (`getReader`):

| Reader          | Types                               | Behavior                                            |
| --------------- | ----------------------------------- | --------------------------------------------------- |
| straightforward | Fighting, Normal, Rock              | never predicts                                      |
| careful         | Water, Grass, Ice, Poison, Steel    | takes the sure thing unless a switch is very likely |
| even            | the other types                     | goes by the odds                                    |
| hard            | Psychic, Dark, Ghost, Flying, Fairy | calls switches early, and can be punished for it    |

They trust their guesses more with every badge the player has, so the first gyms hardly predict and the League does fully. A
boss's mood shifts each guess a little, which only matters when it is close. Bosses use nothing but what they have seen: a
Pokemon that has not come out is a stranger, and the choice already made this turn is hidden.

### Misjudging damage

Bosses do not calculate damage, they estimate it (`run/judgement.ts`). Before two Pokemon have traded hits, a boss is off by a fixed
amount, the same for every move: it knows which move is best, but gets close calls wrong. The typical error is 18% at the first
gym and shrinks with every badge to 5% at the League. The boss sticks with its wrong guess until it sees that Pokemon deal or
take damage, and goes by what it saw from then on. So Choice Specs or a helpful nature surprise it once.

Bosses also fall for bait. A weakened Pokemon that it could knock out tempts a boss to stop guessing switches (`greed` in
`run/mind-games.ts`), so the player can send one in and bring somebody else in for the hit. Straightforward readers always fall
for it, careful and even ones mostly, and hard ones rarely.

Bosses also look ahead (`getImportance`): the HP of whoever does best against the rest of the known team counts for more, so they
save it, and rather sacrifice somebody who has little left to do.

### Moves that pay off later

Everything that is not an attack goes through a small model of the next eight turns (`run/foresight.ts`). The boss plays them out twice,
once attacking all the way and once with the other move first, and takes the difference. So healing, poison, Substitute, boosts
and hazards all cost what a turn really costs right then: a lot for a Pokemon that is about to faint, little for one that can take a
few more hits. Later turns count less, and a knockout that the boss passes up may be gone, because the player can switch.

`getProspect` in `run/boss-strategy.ts` says what each move does. A move that lasts beyond the duel, such as a hazard or the weather, has
a `payoff` on top. When a boss thinks about switching, it counts what the Pokemon in front could still do in the same way, so a lead
sets its hazards before it leaves.

A pivoting attack that does nothing to its target does not let its user leave either, so bosses do not use Volt Switch on a Ground
type. They can still run into an ability that they have not seen.

### Playstyles

Gym leaders, the Elite Four, the Champion and the boss of the evil team each have a playstyle (`run/playstyles.ts`): hyper
offense, stall, pivot, rain, sun, sand, snow or balanced. The type of a boss decides which ones are possible and the seed picks
one, so a poison gym may stall in one run and rush in the next. All other trainers have none, and use the simpler AI.

A playstyle does three things. It picks the team (`content/playstyle-teams.ts`): the ace stays, whoever of the usual team fits
stays too, and the rest makes way for species that suit the plan, with somebody in front who can set hazards or bring the
weather. It picks sets, abilities and moves when the battle starts, never a move too early for the level. And it tells the AI how
much hazards, setup, status, stalling, pivoting and weather are worth (`run/boss-strategy.ts`). Runs from before have balanced bosses.

A weather team always has somebody who brings the weather: the first Pokemon, by ability or by move, and on teams of four or more
somebody in the middle as a backup. The move for it is the one exception to the level rule, because early teams could not have it otherwise.

Nobody sets hazards before the player has four badges (`HAZARD_BADGES`), so gym 5 is the first that can. That is when the TM Shop opens,
and it always has Defog. Earlier bosses with such a playstyle know something else instead.

Before a gym, the town gives away the theme of the leader's team: "Famous for rain!" (`run/opposition-report.ts`). It does not
say how the leader fights, such as whether it predicts switches. The double gym has no theme, and
neither does a team that a friend has drafted.

### The rival

Finn or Ivy shows up three times (`addRival` in `run-generator.ts`), and always has the same random starter as an ace:

1. Right after the player picks a starter, before the first town: one Pokemon at level 3 that knows a single basic attack, with the
   simple AI. Losing would still end the run, which is why it is so weak.
2. On the last route between gyms 3 and 4, in place of a trainer: four Pokemon, a playstyle and the AI of a boss.
3. At the end of Victory Road, with a town right after: six Pokemon, three of them from the second battle and three new ones.

The rival heals the party before the second and third battle (`encounters/rival.ts`), and gives an item after them. Runs from
before have no rival.

### Dialogue

A new run opens with Professor Sean (`welcome` in `encounters/intro.ts`), who explains the rules to those who want to hear them,
and has something to say about the first Pokemon right after it is picked and again before gym 1.

Everything that the professor, the rival and the Champion say is in `encounters/lines.ts`. `pickLine` picks at random, but never
what was said at that moment of the last run (`lastLines`). `{S}` and `{R}` stand for the first Pokemon of the player and the
rival, and a line is left out if that Pokemon is not there. Lines that are only true under some condition have a list or a
constant of their own: when a run ends, `recordFinishedRun` notes how far it got and whether the professor's Pokemon fell
(`lastRun`), so that the professor only teases the player about what really happened. The next run clears that, because a run
that is given up leaves nothing to tease about. The lines of classic mode are not used for the rival and before the Champion's battle.

### Double battles

One gym per run, the 4th, 5th or 6th, has a pair of leaders (`GYM_PAIRS`). A pair of trainers offers a double battle at the
end of three routes; one of them is on the way to the double gym. Winning always yields a held item, or an Ability
Capsule, with the odds of a boss. A trainer with `isPair` makes the battle a double, and the two take turns owning the
team members.

Bosses in a pair choose one after the other. The second knows what the first is about to do, as partners would, so it
finishes off what is weakened and leaves alone what is about to faint. Two opponents may both attack the same Pokemon or
not: `getPressure` weighs all four combinations. Everyone switches only to their own Pokemon.

### Practice

On a development server and in the hosted version, the title menu has a Practice entry that starts in the town before the double gym, gym 8 or the Elite Four with a
random team (`practice.ts`). `?practice=double`, `?practice=gym8` or `?practice=elite4` in the address does the same, and `&seed=` repeats a
team. Practice runs are never saved, and end with a page reload.

### Length

A full run is 69 battles if every offer is turned down, or about 78 if every one is accepted. It used to be 87, against about 210 Pokemon. Automated play of that took roughly 500 turns, at about 4.5 seconds per turn
and 9 seconds between battles on the default game speed. With 5 to 12 seconds of thought per turn and 2 to 5 minutes per
town visit, a winning run took between 2 and 4.5 hours. It should be shorter now, but that has not been measured.

## Hosting

`vercel.json` builds in `app` mode, which needs no login or server: saves stay in the player's browser. The assets are too
large to upload, so `scripts/deploy/fetch-submodules.sh` downloads them during the build at the commits pinned there.
Update those pins whenever the submodules move. The menu
links to the source, which the AGPL asks for wherever the game is hosted.

## Held Items

A Pokemon holds one item at most, on both sides. A thief with full hands steals nothing.

Held items follow the main series (generation 9). Most use the engine's own modifiers, with the numbers corrected for
Pokelocke where the engine differs (Quick Claw, Wide Lens, and berries being eaten at once). Items the engine lacks share
`PokelockeHeldItemModifier`, and `items/held-item-effects.ts` holds what they do. `held-item-effects.test.ts` checks the
numbers in real battles.

## Screens And Mouse

A screen extends `PokelockeScreen`. `ask()` shows it and resolves with the player's choice; it stays on display behind
messages and menus until `close()`. Every screen and UI handler lists its clickable areas in `getHotspots()`: pointing
moves the cursor there and a single click confirms. Areas marked `direct`, such as tabs and arrows, only react to a
click. A right click goes back. The wheel
works like the arrow keys, except on screens that are `isScrollable`: there it scrolls the list and the cursor stays
under the mouse (`scrollBy`). A screen can also let things be dragged (`startDrag`, `drag`, `endDrag`), as the
box does to move Pokemon. Ask for confirmation only when the player may have forgotten something.

The road through the run (`journey-strip.ts`, from `run/journey.ts`) is a strip with a sign for every town and battle that
slides by under an arrow. It shows the last stop, the current one and everything up to the next town. Whoever waits at the end of a route is a "?", except for
somebody who is coming back to return a favor, who shows their face. It shows in town, on the region map, between fights and in battle. In battle, on the region
map and in encounters, the team is also listed down the left side (`team-column.ts`): everyone keeps their place there when they switch. A click on its arrow
folds it out to show names, levels and HP.

Party screens take after the fifth generation. They share the cards in `ui/party-card.ts` and the option menu in
`ui/option-menu.ts`; `pickOption` asks something on top of any open screen. Every party menu offers a summary, where
pointing at a move shows its power and accuracy, and a new nickname (`ui/rename.ts`).

In town, Auto-heal (on by default) and Auto-level (off by default) do the work of the Pokemon Center and the PC's Rare
Candy on arrival. The switches are part of the permanent save, so they hold for every run.

## Unlocks

- Everything ever caught can be a starter from then on, legendaries included. Evolved catches bring the first stage of their
  line (`caughtStarters`, `getStartersOf`). Saves from before get the list from the Pokedex, once (`importCaughtStarters`).
- A starter from a family that was caught in the last run has perfect IVs and a nature that the player picks by telling
  Professor Sean what it is good and bad at. The starter list shows these first, marked "IV". Legendaries never get this.
- Everybody in the party when the Champion is beaten can be shiny when a run starts with it, along with the rest of its
  evolution line (`winners`). The shiny star in the starter list is the mark of a win. It is for looks only.
- A starter that wins a run can use its hidden ability from then on (`hiddenAbilityUnlocks`).
- Achievements are only for the 33 species that never appear in the wild, most of them mythical. Each takes a win in a run
  where the player caught a legendary, under a condition of its own. A test compares the list with the wild Pokemon.
- The cog in the top left opens the menu in battle, in encounters and in town, like Escape does (`ui/menu-cog.ts`). In the middle of an
  attack, it turns yellow and the menu opens as soon as it can.
- Screens faster than 100 Hz draw every second frame or fewer (`FRAME_LIMIT`), which keeps laptops cooler. The speed of the game is the same.
- Opponents' held items are not shown. The town only says how many of a boss's Pokemon hold one.
- Starters that came from eggs or achievements in earlier versions stay available.

## Rules Worth Knowing

- Wild levels come from `getWildLevel` in `run-generator.ts`, and are refreshed when a save is loaded.
- There are ten towns (`town/towns.ts`). The visits before and after a gym are to the same one, until the player takes a route.
  Each has a made-up name of its own, picked by the seed.
- A shop is the same before and after the gym, and counters that a badge unlocks open in the next town. Stock is limited per town
  (`town/town-stock.ts`): for example 10 Poke Balls, 5 Potions, 2 of an evolution item, and one of each TM and held item. What was
  bought stays gone until the next town. In co-op, the two share the stock.
- One mall is guaranteed in every run, in a town before gym 3 or 4, and half of the runs have a second one after gym 5.
  Malls open every counter and carry twice the TMs. After gym 1, a Pokemart has a 65% chance of a special: held items
  or TMs that it does not normally sell. The town marks either with a "!" until the shop is visited. All of it follows
  from the seed (`town/town-shop.ts`), so reloading changes nothing.
- Evolution items only turn up if somebody in the party or the box can use them. Each has a 50% chance of being in a
  Pokemart (80% with the town upgrade), and malls have them all. Trainers who are not bosses have a 15% chance of handing
  one over instead of their usual prize, as long as it is not in the bag yet. They can be used right away or from the bag.
- A route is a catch, its trainers and one encounter. Of the stretches between towns, two have one route, four have two and
  two have three. There are 16 routes and 16 required trainers on them in all (`run/route-plan.ts`).
- About 60% of encounters are trainers who show the size of their team, the exact prize and the money, and can be turned
  down. The rest are people (`encounters/encounter-plan.ts`). Nobody shows up twice in a row, or when they would be of no
  use. Practice has none.
- The end of route 2 is always Professor Sean, with three Pokemon to pick one from. It is a random draft from about 440
  species (`draftGiftPokemon`). The first Pokemon of the player only changes the odds, by its base stat total once fully
  evolved: a weak one makes strong gifts likelier, a strong or legendary one the opposite. No type is guaranteed. With
  Magikarp or Feebas as the starter, this happens at the start of the run.
- With three or fewer living Pokemon before gym 2 or later, a breeder offers three as well, one of them good against that gym,
  once per run.
  The box and a Pokemon that is lent out count as living, an egg does not.
- One or two people per run ask for a favor, one at a time (`encounters/favors.ts`): lending a Pokemon until after the gym for
  a strong move, keeping an egg in the party until then, Super Potions for a rare held item, or money for an evolution
  item. The last two pay off two routes later. An egg takes a party slot, so check `getPartyLimit` instead of the
  maximum party size.
- One required trainer on the way to gym 3 is a grunt of the evil team, who cannot be turned down. Whoever they were robbing
  returns after gym 4 with something against that team.
- The hideout is a grunt, an admin, a grunt and the boss. A champion heals the party after the admin and the boss.
- The evil team's boss gives up a Master Ball, and a legendary waits right behind them. From badge 5 on, each wild
  Pokemon has a 10% chance of being a lesser legendary (`content/legendaries.ts`). Once caught, they can be
  starters.
- Every trainer except the Champion hands over a prize (`content/battle-finds.ts`): supplies, or a held item the player does
  not have yet. Leaders and bosses always give an item.
- Nothing gives a Hyper Potion before the third badge. With three badges, most of them are Super Potions instead, and from the
  fourth on they are as common as ever (`content/supply-limits.ts`). What is found in larger numbers is sometimes one short,
  which makes about 5% fewer items in all.
- Items are common, uncommon, rare or epic (`content/item-odds.ts`). The odds of each depend on the badges and on the
  source: a trainer, a boss, a Pokemart or a mall. Before badge 2 no prize is rare, which keeps Choice items and the like
  out of the early game. Shops roll their held items for every town.
- Battle powers (`rules/battle-powers.ts`): the Mega Bracelet, Dynamax Band, Tera Orb and Z-Ring. Every run gets one with
  badge 4 and a second one with badge 7, and 15% of runs a third one with badge 8. Mega and Gigantamax only come up if the party or the box can
  use them right away, and are then three times as likely as the other two. Each works once per battle, and forms last
  until it ends.
- Every power also needs an item (`items/power-items.ts`): the Mega Stone of the Pokemon, Max Mushrooms, the Z-Crystal of
  the move's type, or a Tera Shard to change a Tera Type. One comes with the power, picked for somebody in the party, or
  else in the box (`rules/power-gifts.ts`). Stones and crystals have to be held, take up the only
  held-item slot, and cannot be knocked off or stolen. Unlike other held items, they go back to the bag if
  the holder faints.
  Mushrooms and shards are used up on one Pokemon. More of them turn up like evolution items: a 50% chance each in a
  Pokemart, up to two for each power, up to four in malls, and a 15% chance from trainers who are not bosses.
- The Tera Type of a Pokemon is one of its own types at random, and stays so when it evolves, unless a shard changed it.
- A Z-Move (`rules/z-moves.ts`) is a copy of the chosen attack with the power, name and accuracy of the main series.
  Status moves cannot become one.
- The Ability Capsule is the only epic item. It gives a Pokemon its hidden ability.
- Every shop buys items for half their price, including what the party is holding. The Master Ball and the items
  for battle powers cannot be sold.
- Every run takes place on an island of its own (`run/region.ts`), with all 26 places (`content/places.ts`) shuffled like
  the pieces of a puzzle. A route leads to any place that touches the last one, going back included, so there are always at
  least three choices of at least three kinds. No place is locked, but the eight wildest are at least three routes from the
  start, which puts them out of reach before gym 1. Sea and Seabed are always on the coast. Pointing at a place that is out
  of reach shows how many routes away it is and what lives there. The region map shows the real chance of each type, worked out from the biome's pool, the time of day, the level
  and what the player already has (`content/wild-odds.ts`).
- Battles give experience to everyone who is still standing, up to the level cap (`rules/experience.ts`). A team that
  never trains at the PC reaches the gyms about two levels below the cap if it accepts half of the battles on offer, and three if it accepts none.
- The move reminder only sells a move once the Pokemon has reached the level where its family, or else the average
  learner, gets it (`rules/move-levels.ts`). The same goes for strong moves that evolved species list at level 1, and
  for opponents. Later moves cost more.
- Opponents never have one-hit knockout moves. Before badge 3 they do not have Explosion, Destiny Bond and the like
  either (`rules/fair-moves.ts`).
- An evolution can be stopped. The PC offers it again at any level.
- Levelling up never asks about moves. Moves fill empty slots, and the rest wait in the PC's move screen.
- Routes between two gyms run back to back without a town visit.
- Town upgrades are kept between runs. They add services, not power.
- If the whole party faints the run is over, even if there are Pokemon in the box.
- Menus opened during a screen fade must go through `ui/menu.ts`, which waits for the fade to finish.
