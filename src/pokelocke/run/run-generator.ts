/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defaultStarterSpecies } from "#app/constants";
import { signatureSpecies } from "#balance/signature-species";
import { BiomeId } from "#enums/biome-id";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { TrainerType } from "#enums/trainer-type";
import { pickEnemyItem } from "#pokelocke/content/enemy-items";
import {
  DOUBLE_GYM_BADGES,
  ELITE_FOUR_LEVEL_CAP,
  EVIL_TEAM_AFTER_BADGE,
  EVIL_TEAM_LEVEL_CAP,
  GYM_LEADER_HELD_ITEMS,
  GYM_LEADER_LEVEL_GAPS,
  GYM_LEADER_TEAM_SIZES,
  LATE_GYM_TYPES,
  POKELOCKE_GYM_LEVEL_CAPS,
  POKELOCKE_GYM_TYPE_POOL,
  VICTORY_ROAD_LEVEL_CAP,
} from "#pokelocke/content/gym-plan";
import { pickPlaystyle, pickPlaystyleTeam } from "#pokelocke/content/playstyle-teams";
import { getRouteItemRewardPoolSize } from "#pokelocke/content/route-item-rewards";
import { getFinalForm, getTrainerSpeciesPool } from "#pokelocke/content/species-pools";
import {
  CHAMPIONS,
  ELITE_FOUR_BY_TYPE,
  EVIL_TEAMS,
  type EvilTeamProfile,
  GYM_LEADERS_BY_TYPE,
  GYM_PAIRS,
  type GymPair,
  getGymBiome,
  getGymTrainerType,
  ROUTE_TRAINERS,
  VETERAN_TRAINERS,
} from "#pokelocke/content/trainer-plan";
import { FREE_PLAYSTYLES, getStyle, PLAYSTYLES_BY_TYPE, type PlaystyleId } from "#pokelocke/run/playstyles";
import { moveToPlan, undoRestart } from "#pokelocke/run/resume";
import { planRoutes, type RouteSpot } from "#pokelocke/run/route-plan";
import {
  PokelockeNodeKind,
  type PokelockeNodePlan,
  PokelockeStepKind,
  type PokelockeStepPlan,
  type PokelockeTeamMember,
  type PokelockeThreatBand,
  type PokelockeTrainerPlan,
} from "#pokelocke/run/run-node";
import type { PokelockeGeneratedRunPlan, PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { generateTmStock } from "#pokelocke/town/tm-stock";

/** Bump when the plan's shape changes, so that older sessions move to a new plan instead of crashing; see `resume.ts`. */
export const POKELOCKE_PLAN_VERSION = 4;

const STARTING_POKE_BALLS = 5;
/** Leaders from this badge on Terastallize their ace. */
const FIRST_TERA_BADGE = 5;

export interface TrainerOptions {
  id: string;
  threatBand: PokelockeThreatBand;
  trainerType: TrainerType;
  types: readonly PokemonType[];
  /** Level of each team member, weakest first; the last one is the ace. */
  levels: number[];
  maxCost: number;
  signature?: readonly (SpeciesId | SpeciesId[])[];
  typeHint?: PokemonType;
  /** How many team members hold an item, starting with the ace. */
  heldItems?: number;
  /** Badges the player has by then, which decides how nasty those items are. */
  badges: number;
  /** Weakest final evolution allowed on the team, by base stat total. */
  minTotal?: number;
  /** Type the ace Terastallizes into; `"own"` is its first type. */
  aceTera?: PokemonType | "own";
  isPair?: boolean;
  /** The ways in which a boss may play; one of them is picked, and the team built around it. */
  playstyles?: readonly PlaystyleId[] | undefined;
  /** A playstyle and a team that were decided on before, ace last. */
  playstyle?: PlaystyleId;
  species?: readonly SpeciesId[];
}

/** The rival is weaker than any starter, because losing the first battle would end the run. */
const FIRST_RIVAL_LEVEL = 3;
/** The rival waits on the last route before the gym after this many badges. */
const RIVAL_BADGES = 3;
const RIVAL_TEAM_SIZE = 4;
/** How many of them, the ace included, are still there in the last battle. */
const RIVAL_FAMILIAR = 3;

export function generatePokelockeRunPlan(seed: string): PokelockeGeneratedRunPlan {
  const picker = new SeededPicker(seed);
  const gymPair = picker.pick(GYM_PAIRS);
  const doubleGymIndex = picker.pick(DOUBLE_GYM_BADGES) - 1;
  const gymTypes = pickGymTypes(picker, gymPair.type, doubleGymIndex);
  const eliteFourTypes = picker.pickUnique(
    POKELOCKE_GYM_TYPE_POOL.filter(type => ELITE_FOUR_BY_TYPE[type] !== undefined),
    4,
  );
  const evilTeam = picker.pick(EVIL_TEAMS);

  const nodes: PokelockeNodePlan[] = [];
  const routes = planRoutes(picker, gymTypes.length, doubleGymIndex);
  gymTypes.forEach((gymType, gymIndex) => {
    nodes.push(
      ...routes.filter(({ badges }) => badges === gymIndex).map(route => createRoute(picker, route, evilTeam)),
    );
    nodes.push(createGym(picker, gymType, gymIndex, gymIndex === doubleGymIndex ? gymPair : undefined));
    if (gymIndex + 1 === EVIL_TEAM_AFTER_BADGE) {
      nodes.push(createEvilTeam(picker, evilTeam));
    }
  });
  addLegendary(nodes);
  nodes.push(createVictoryRoad(picker), createEliteFour(picker, eliteFourTypes), createChampion(picker));
  addRival(new SeededPicker(`${seed}-rival`), nodes);

  return {
    version: POKELOCKE_PLAN_VERSION,
    gymTypes,
    eliteFourTypes,
    evilTeamName: evilTeam.name,
    nodes,
    tmStock: generateTmStock(picker),
  };
}

/**
 * The rival gets a starter right after the player does, and comes back twice.
 * The starter always stays, some of the others are replaced on the way.
 */
function addRival(picker: SeededPicker, nodes: PokelockeNodePlan[]): void {
  const ace = picker.pick(defaultStarterSpecies);
  const female = picker.nextInt(2) === 1;
  const pool = getTrainerSpeciesPool([], 4, 480).filter(speciesId => speciesId !== ace);
  const playstyle = pickPlaystyle(picker, FREE_PLAYSTYLES, pool);
  const team = pickPlaystyleTeam(picker, getStyle(playstyle, RIVAL_BADGES), [ace], pool, RIVAL_TEAM_SIZE);
  const familiar = team.slice(0, RIVAL_FAMILIAR - 1);
  const unknown = pool.filter(speciesId => !team.includes(speciesId));
  const newcomers = pickPlaystyleTeam(picker, getStyle(playstyle, 8), [ace], unknown, 7 - RIVAL_FAMILIAR).slice(0, -1);

  const createStep = (
    options: Pick<TrainerOptions, "id" | "trainerType" | "levels" | "badges" | "species"> & Partial<TrainerOptions>,
  ) => ({
    ...trainerStep({
      ...createTrainer(picker, { threatBand: "boss", types: [], maxCost: 4, playstyle, ...options }),
      female,
    }),
    isRival: true,
  });

  const routes = nodes.filter(node => node.kind === PokelockeNodeKind.ROUTE && node.badges === RIVAL_BADGES);
  const route = routes.at(-1)!;
  // The rival takes the place of a trainer, so that the way to the gym does not get any longer.
  routes.findLast(({ steps }) => steps.length > 1)?.steps.pop();
  route.steps.push(
    createStep({
      id: "rival-2",
      trainerType: TrainerType.RIVAL_4,
      levels: bossLevels(route.levelCap - 1, RIVAL_TEAM_SIZE),
      species: team,
      heldItems: 2,
      badges: RIVAL_BADGES,
    }),
  );
  nodes
    .find(({ kind }) => kind === PokelockeNodeKind.VICTORY_ROAD)!
    .steps.push(
      createStep({
        id: "rival-3",
        trainerType: TrainerType.RIVAL_6,
        levels: bossLevels(VICTORY_ROAD_LEVEL_CAP, 6),
        // Whoever comes out first has a job to do, so that one is always somebody familiar.
        species: [familiar[0], ...newcomers, ...familiar.slice(1), ace],
        heldItems: 4,
        badges: 8,
        aceTera: "own",
      }),
    );

  const { playstyle: _, ...beginner } = createTrainer(picker, {
    id: "rival-1",
    threatBand: "moderate",
    trainerType: TrainerType.RIVAL,
    types: [],
    maxCost: 4,
    levels: [FIRST_RIVAL_LEVEL],
    species: [ace],
    badges: 0,
  });
  nodes.unshift({
    id: "rival",
    kind: PokelockeNodeKind.RIVAL,
    label: "Your Rival",
    levelCap: nodes[0].levelCap,
    townBefore: false,
    biome: BiomeId.TOWN,
    steps: [{ ...trainerStep({ ...beginner, female, isBeginner: true }), isRival: true }],
  });
}

/** Put a guaranteed legendary behind the evil team's boss. */
function addLegendary(nodes: PokelockeNodePlan[]): void {
  const index = nodes.findIndex(node => node.kind === PokelockeNodeKind.EVIL_TEAM) + 1;
  const { biome } = nodes[index - 1];
  nodes.splice(index, 0, {
    id: "legendary",
    kind: PokelockeNodeKind.LEGENDARY,
    label: "Hidden Chamber",
    // The next town comes after it, so nobody can be trained in between.
    levelCap: EVIL_TEAM_LEVEL_CAP,
    townBefore: false,
    ...(biome === undefined ? {} : { biome }),
    steps: [{ id: "legendary-catch", kind: PokelockeStepKind.WILD_ENCOUNTER, wildLevel: EVIL_TEAM_LEVEL_CAP }],
  });
}

function pickGymTypes(picker: SeededPicker, doubleType: PokemonType, doubleIndex: number): PokemonType[] {
  const [opener] = picker.pickUnique(
    POKELOCKE_GYM_TYPE_POOL.filter(type => type !== doubleType && !LATE_GYM_TYPES.includes(type)),
    1,
  );
  const rest = picker.pickUnique(
    POKELOCKE_GYM_TYPE_POOL.filter(type => type !== opener && type !== doubleType),
    POKELOCKE_GYM_LEVEL_CAPS.length - 2,
  );
  return [opener, ...rest].toSpliced(doubleIndex, 0, doubleType);
}

/** Levels of the first wild Pokemon, which an untrained starter has to survive. */
const OPENING_WILD_LEVELS = [4, 6] as const;

/** Wild Pokemon stay well below the level cap, so that catching one is not a fight for survival. */
export function getWildLevel(routeNumber: number, badges: number): number {
  return OPENING_WILD_LEVELS[routeNumber - 1] ?? POKELOCKE_GYM_LEVEL_CAPS[badges] - 7;
}

/** The level of the weakest trainers on a route. */
export function getRouteLevel(badges: number, position: number): number {
  // The routes after the first of a stretch sit slightly closer to the cap.
  // The opening routes are gentler still, because the starter has to carry them almost alone.
  // Later on the player has the tools to deal with trainers close to the cap.
  return (
    POKELOCKE_GYM_LEVEL_CAPS[badges]
    - (position === 0 ? 6 : 5)
    - (badges === 0 ? 1 : 0)
    + (badges >= 5 ? 2 : badges >= 2 ? 1 : 0)
  );
}

function createRoute(
  picker: SeededPicker,
  { number: routeNumber, badges, position, trainers, hasGrunt, encounter }: RouteSpot,
  evilTeam: EvilTeamProfile,
): PokelockeNodePlan {
  const id = `route-${routeNumber}`;
  const levelCap = POKELOCKE_GYM_LEVEL_CAPS[badges];
  const baseLevel = getRouteLevel(badges, position);
  const maxCost = 2 + Math.floor(badges / 2);
  const size = badges === 0 ? 1 : badges < 4 ? 2 : 3;

  const createRouteTrainer = (index: number, isGrunt: boolean): PokelockeStepPlan => {
    // The second trainer of a route is the one to watch.
    const heldItems = index === 1 ? (badges >= 5 ? 1 : 0) : badges >= 5 ? 2 : badges >= 2 ? 1 : 0;
    const team = size + (index === 2 && badges === 0 ? 1 : 0);
    const profile = isGrunt
      ? { trainerType: evilTeam.grunt, types: evilTeam.types }
      : badges >= 5 && picker.nextInt(2) === 0
        ? { trainerType: picker.pick(VETERAN_TRAINERS), types: [] }
        : picker.pick(ROUTE_TRAINERS);
    const step = trainerStep(
      createTrainer(picker, {
        id: `${id}-trainer-${index}`,
        threatBand: index === 1 ? "moderate" : "high",
        trainerType: profile.trainerType,
        types: profile.types,
        levels: Array.from({ length: team }, (_, i) => baseLevel + index - 1 + Math.floor(i / 2)),
        maxCost,
        heldItems,
        badges,
        minTotal: badges >= 5 ? 440 : 0,
      }),
    );
    return isGrunt ? { ...step, isAmbush: true } : step;
  };
  // Somebody who is alone on a route is the one to watch, except on the very first.
  const trainerIndexes = trainers === 1 ? [routeNumber === 1 ? 1 : 2] : [1, 2].slice(0, trainers);

  return {
    id,
    kind: PokelockeNodeKind.ROUTE,
    label: `Route ${routeNumber}`,
    levelCap,
    townBefore: position === 0,
    badges,
    position,
    encounter,
    itemRewardId: `${id}-item-${picker.nextInt(getRouteItemRewardPoolSize(badges)) + 1}`,
    steps: [
      { id: `${id}-catch`, kind: PokelockeStepKind.WILD_ENCOUNTER, wildLevel: getWildLevel(routeNumber, badges) },
      ...trainerIndexes.map((index, order) => createRouteTrainer(index, hasGrunt && order === 0)),
    ],
  };
}

function createGym(picker: SeededPicker, gymType: PokemonType, gymIndex: number, pair?: GymPair): PokelockeNodePlan {
  const badgeNumber = gymIndex + 1;
  const id = `gym-${badgeNumber}`;
  const levelCap = POKELOCKE_GYM_LEVEL_CAPS[gymIndex];
  const maxCost = 3 + Math.floor(gymIndex / 2);
  const trainerSizes = gymIndex < 2 ? [1, 1] : gymIndex < 5 ? [2, 2] : [2, 3];
  const leaders = pair ? picker.pickUnique(pair.leaders, 2) : [picker.pick(GYM_LEADERS_BY_TYPE[gymType])];
  const teamSize = GYM_LEADER_TEAM_SIZES[gymIndex];

  return {
    id,
    kind: PokelockeNodeKind.GYM,
    label: `${pair ? "Double Gym" : "Gym"} ${badgeNumber}`,
    levelCap,
    townBefore: true,
    biome: getGymBiome(gymType),
    type: gymType,
    badgeNumber,
    // Whoever was saved from the grunt comes back right before the hideout.
    ...(badgeNumber === EVIL_TEAM_AFTER_BADGE ? { encounter: "friend" as const } : {}),
    steps: [
      ...[1, 2].map(index =>
        trainerStep(
          createTrainer(picker, {
            id: `${id}-trainer-${index}`,
            threatBand: "veryHigh",
            trainerType: getGymTrainerType(gymType),
            types: [gymType],
            levels: Array.from({ length: trainerSizes[index - 1] }, () => levelCap - 5 + index),
            maxCost,
            typeHint: gymType,
            heldItems: gymIndex === 0 ? 0 : 1,
            badges: gymIndex,
            minTotal: gymIndex >= 4 ? 440 : 0,
          }),
        ),
      ),
      trainerStep(
        createTrainer(picker, {
          id: `${id}-leader`,
          threatBand: "boss",
          trainerType: leaders[0],
          types: [gymType],
          levels: bossLevels(levelCap, teamSize, GYM_LEADER_LEVEL_GAPS[gymIndex]),
          maxCost: maxCost + 1,
          signature: pair ? getPairSignature(leaders, teamSize) : signatureSpecies[TrainerType[leaders[0]]],
          isPair: !!pair,
          typeHint: gymType,
          heldItems: GYM_LEADER_HELD_ITEMS[gymIndex],
          badges: gymIndex,
          minTotal: gymIndex >= 6 ? 470 : gymIndex >= 3 ? 440 : 0,
          playstyles: PLAYSTYLES_BY_TYPE[gymType],
          ...(badgeNumber >= FIRST_TERA_BADGE ? { aceTera: gymType } : {}),
        }),
      ),
    ],
  };
}

/** Deal out the signature species of a pair, ace first, so that everyone gets the slots that they own. */
function getPairSignature(leaders: readonly TrainerType[], teamSize: number): (SpeciesId | SpeciesId[])[] {
  const species = leaders.map(leader => signatureSpecies[TrainerType[leader]]);
  return Array.from({ length: teamSize }, (_, index) => {
    const owner = (teamSize - 1 - index) % 2;
    return species[owner][Math.floor(index / 2)];
  });
}

function createEvilTeam(picker: SeededPicker, team: EvilTeamProfile): PokelockeNodePlan {
  const cap = EVIL_TEAM_LEVEL_CAP;
  const id = "evil-team";
  const grunt = (index: number, level: number) =>
    trainerStep(
      createTrainer(picker, {
        id: `${id}-grunt-${index}`,
        threatBand: "high",
        trainerType: team.grunt,
        types: team.types,
        levels: [level, level],
        maxCost: 4,
        heldItems: 1,
        badges: EVIL_TEAM_AFTER_BADGE,
      }),
    );
  const boss = (suffix: string, trainerType: TrainerType, levels: number[], heldItems: number) =>
    trainerStep(
      createTrainer(picker, {
        id: `${id}-${suffix}`,
        threatBand: "boss",
        trainerType,
        types: team.types,
        levels,
        maxCost: 5,
        heldItems,
        badges: EVIL_TEAM_AFTER_BADGE,
        minTotal: 440,
        ...(trainerType === team.boss ? { playstyles: FREE_PLAYSTYLES } : {}),
      }),
    );

  return {
    id,
    kind: PokelockeNodeKind.EVIL_TEAM,
    label: `${team.name} Hideout`,
    levelCap: cap,
    townBefore: true,
    biome: team.biome,
    steps: [
      grunt(1, cap - 4),
      { ...boss("admin", picker.pick(team.admins), bossLevels(cap - 1, 3), 2), healer: team.champion },
      grunt(2, cap - 3),
      { ...boss("boss", team.boss, bossLevels(cap, 5), 4), healer: team.champion },
    ],
  };
}

function createVictoryRoad(picker: SeededPicker): PokelockeNodePlan {
  const cap = VICTORY_ROAD_LEVEL_CAP;
  return {
    id: "victory-road",
    kind: PokelockeNodeKind.VICTORY_ROAD,
    label: "Victory Road",
    levelCap: cap,
    townBefore: true,
    biome: BiomeId.MOUNTAIN,
    steps: [1, 2, 3].map(index =>
      trainerStep(
        createTrainer(picker, {
          id: `victory-road-trainer-${index}`,
          threatBand: "veryHigh",
          trainerType: picker.pick(VETERAN_TRAINERS),
          types: [],
          levels: bossLevels(cap - 2, 2 + index),
          maxCost: 6,
          heldItems: index,
          badges: 8,
          minTotal: 480,
        }),
      ),
    ),
  };
}

function createEliteFour(picker: SeededPicker, types: PokemonType[]): PokelockeNodePlan {
  return {
    id: "elite-four",
    kind: PokelockeNodeKind.ELITE_FOUR,
    label: "Elite Four",
    levelCap: ELITE_FOUR_LEVEL_CAP,
    townBefore: true,
    biome: BiomeId.TEMPLE,
    steps: types.map((type, index) => ({
      ...trainerStep(
        createTrainer(picker, {
          id: `elite-four-${index + 1}`,
          threatBand: "boss",
          trainerType: picker.pick(ELITE_FOUR_BY_TYPE[type]),
          types: [type],
          levels: bossLevels(ELITE_FOUR_LEVEL_CAP - 4 + index, index < 2 ? 4 : 5),
          maxCost: 7,
          typeHint: type,
          heldItems: 2 + Math.floor(index / 2),
          badges: 8,
          minTotal: 480,
          aceTera: type,
          playstyles: PLAYSTYLES_BY_TYPE[type],
        }),
      ),
      // There is no town until the end, and running out of potions should not decide the finale.
      healAfter: true,
    })),
  };
}

function createChampion(picker: SeededPicker): PokelockeNodePlan {
  return {
    id: "champion",
    kind: PokelockeNodeKind.CHAMPION,
    label: "Champion",
    levelCap: ELITE_FOUR_LEVEL_CAP,
    townBefore: false,
    biome: BiomeId.TEMPLE,
    steps: [
      trainerStep(
        createTrainer(picker, {
          id: "champion",
          threatBand: "boss",
          trainerType: picker.pick(CHAMPIONS),
          types: [],
          levels: bossLevels(ELITE_FOUR_LEVEL_CAP, 6),
          maxCost: 8,
          heldItems: 6,
          badges: 8,
          minTotal: 510,
          aceTera: "own",
          playstyles: FREE_PLAYSTYLES,
        }),
      ),
    ],
  };
}

/**
 * Levels for a boss team: the ace sits at the cap and everyone else a little below it.
 * @param maxGap - The most levels that anybody can be below the ace
 */
function bossLevels(aceLevel: number, size: number, maxGap = 2): number[] {
  return Array.from({ length: size }, (_, index) =>
    index === size - 1 ? aceLevel : aceLevel - Math.min(maxGap, index < size / 2 ? 2 : 1),
  );
}

export function trainerStep(trainer: PokelockeTrainerPlan): PokelockeStepPlan {
  return { id: trainer.id, kind: PokelockeStepKind.TRAINER_BATTLE, opponent: trainer };
}

export function createTrainer(picker: SeededPicker, options: TrainerOptions): PokelockeTrainerPlan {
  const { id, threatBand, trainerType, types, levels, maxCost, typeHint } = options;
  // Signature species are listed ace first, whereas teams send the ace out last.
  const signatures = (options.signature ?? [])
    .slice(0, levels.length)
    .map(entry => (Array.isArray(entry) ? picker.pick(entry) : entry))
    .reverse();
  const pool = getTrainerSpeciesPool(types, maxCost, options.minTotal).filter(
    speciesId => !signatures.includes(speciesId),
  );
  const playstyle =
    options.playstyle ?? (options.playstyles && pickPlaystyle(picker, options.playstyles, [...signatures, ...pool]));
  // A pair takes turns owning the slots, so its team stays as it was dealt out.
  const species =
    options.species
    ?? (playstyle && !options.isPair
      ? pickPlaystyleTeam(picker, getStyle(playstyle, options.badges), signatures, pool, levels.length)
      : [...picker.pickUnique(pool, levels.length - signatures.length), ...signatures]);

  const team: PokelockeTeamMember[] = species.map((speciesId, index) => ({ speciesId, level: levels[index] }));
  // The ace gets first pick, then the team member before it, and so on.
  const taken = new Set<string>();
  for (const member of team.toReversed().slice(0, options.heldItems ?? 0)) {
    member.heldItemId = pickEnemyItem(picker, member.speciesId, options.badges, taken);
    taken.add(member.heldItemId);
  }
  const ace = team.at(-1)!;
  if (options.aceTera !== undefined) {
    ace.teraType = options.aceTera === "own" ? getFinalForm(ace.speciesId).type1 : options.aceTera;
  }

  return {
    id,
    threatBand,
    trainerType,
    female: picker.nextInt(2) === 1,
    ...(options.isPair ? { isPair: true } : {}),
    ...(typeHint === undefined ? {} : { typeHint }),
    ...(playstyle === undefined ? {} : { playstyle }),
    team,
  };
}

export function createInitialPokelockeSessionData(seed: string): PokelockeSessionData {
  const generatedPlan = generatePokelockeRunPlan(seed);
  return {
    runId: seed,
    runSeed: seed,
    currentNodeId: "town",
    currentLevelCap: generatedPlan.nodes[0].levelCap,
    badges: 0,
    caughtFamilies: [],
    routeCatchLedger: [],
    deathBox: [],
    livingBox: [],
    bag: [
      { itemId: "poke-ball", quantity: STARTING_POKE_BALLS },
      { itemId: "potion", quantity: 2 },
      { itemId: "antidote", quantity: 1 },
      { itemId: "paralyze-heal", quantity: 1 },
    ],
    heldItemSlots: [],
    generatedPlan,
    progress: {
      nextBattleIndex: 0,
      settledBattleIndex: 0,
      claimedRouteItemRewardIds: [],
      visitedTownNodeIds: [],
      inPrep: true,
    },
  };
}

/** Runs that were started before a balance change get the current wild levels too. */
function refreshWildLevels({ nodes }: PokelockeGeneratedRunPlan): void {
  const routes = nodes.filter(node => node.kind === PokelockeNodeKind.ROUTE);
  for (const [index, { steps, badges = 0 }] of routes.entries()) {
    for (const step of steps.filter(({ kind }) => kind === PokelockeStepKind.WILD_ENCOUNTER)) {
      step.wildLevel = getWildLevel(index + 1, badges);
    }
  }
}

/**
 * Bring a saved session up to date with the current plan format.
 * Runs saved in an older format get a new plan, and go on from the place that they had got to.
 */
export function upgradePokelockeSession(
  session: PokelockeSessionData,
  partyLevels: readonly number[] = [],
): PokelockeSessionData {
  if (session.generatedPlan?.version === POKELOCKE_PLAN_VERSION) {
    refreshWildLevels(session.generatedPlan);
    undoRestart(session, partyLevels);
    return session;
  }
  return moveToPlan(session, generatePokelockeRunPlan(session.runSeed));
}
