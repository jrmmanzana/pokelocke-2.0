/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { WeatherType } from "#enums/weather-type";

/**
 * How bosses differ from each other. A playstyle decides who is on the team, what they know,
 * and how much the AI (`boss-moves.ts`) values each kind of move. Trainers who are not bosses have none.
 */
export type PlaystyleId = "balanced" | "hyperOffense" | "stall" | "pivot" | "rain" | "sun" | "sand" | "snow";

export interface Playstyle {
  id: PlaystyleId;
  /** How much more, or less, than usual the AI values these. */
  hazards: number;
  setup: number;
  status: number;
  /** Protecting and healing. */
  stall: number;
  pivot: number;
  weather: number;
  /** How much its own HP counts, on top of the temper of the boss. */
  caution: number;
  /** The share of its HP that it may lose this turn and still set up. */
  setupRisk: number;
  weatherType?: WeatherType;
  /** Roles of competitive sets that suit it, best first. */
  roles: readonly string[];
  /** Moves that everybody should know one of, for each list. */
  moves: readonly (readonly MoveId[])[];
  /** The same for whoever comes out first, if that is somebody with a job of its own. */
  leadMoves: readonly (readonly MoveId[])[];
}

export const HAZARDS: readonly MoveId[] = [MoveId.STEALTH_ROCK, MoveId.SPIKES, MoveId.STICKY_WEB, MoveId.TOXIC_SPIKES];
const SETUP = [
  MoveId.SHELL_SMASH,
  MoveId.QUIVER_DANCE,
  MoveId.DRAGON_DANCE,
  MoveId.SWORDS_DANCE,
  MoveId.NASTY_PLOT,
  MoveId.CALM_MIND,
  MoveId.BULK_UP,
  MoveId.SHIFT_GEAR,
  MoveId.COIL,
  MoveId.AGILITY,
  MoveId.ROCK_POLISH,
] as const;
const RECOVERY = [
  MoveId.RECOVER,
  MoveId.ROOST,
  MoveId.SLACK_OFF,
  MoveId.SOFT_BOILED,
  MoveId.MILK_DRINK,
  MoveId.SHORE_UP,
  MoveId.STRENGTH_SAP,
  MoveId.MOONLIGHT,
  MoveId.SYNTHESIS,
  MoveId.MORNING_SUN,
] as const;
const PIVOTS = [
  MoveId.U_TURN,
  MoveId.VOLT_SWITCH,
  MoveId.FLIP_TURN,
  MoveId.PARTING_SHOT,
  MoveId.TELEPORT,
  MoveId.CHILLY_RECEPTION,
] as const;

const STALLING = [
  [MoveId.TOXIC, MoveId.WILL_O_WISP, MoveId.LEECH_SEED, MoveId.THUNDER_WAVE],
  [...RECOVERY, MoveId.BANEFUL_BUNKER, MoveId.SPIKY_SHIELD, MoveId.PROTECT],
] as const;

const BALANCED: Playstyle = {
  id: "balanced",
  hazards: 1,
  setup: 1,
  status: 1,
  stall: 1,
  pivot: 1,
  weather: 1,
  caution: 1,
  setupRisk: 0.35,
  roles: ["Bulky Attacker", "Wallbreaker", "Fast Attacker", "Setup Sweeper", "Bulky Setup", "Fast Bulky Setup"],
  moves: [],
  leadMoves: [],
};

function createWeatherStyle(id: PlaystyleId, weatherType: WeatherType, move: MoveId): Playstyle {
  return {
    ...BALANCED,
    id,
    weather: 1.6,
    weatherType,
    roles: ["Fast Attacker", "Wallbreaker", "Setup Sweeper", "Bulky Attacker"],
    leadMoves: [[move]],
  };
}

export const PLAYSTYLES: Readonly<Record<PlaystyleId, Playstyle>> = {
  balanced: BALANCED,
  // Hazards from a lead that is not meant to last, then one sweeper after the other
  hyperOffense: {
    ...BALANCED,
    id: "hyperOffense",
    hazards: 1.6,
    setup: 1.4,
    status: 0.8,
    stall: 0.6,
    caution: 0.75,
    setupRisk: 0.5,
    roles: ["Setup Sweeper", "Fast Bulky Setup", "Fast Attacker", "Wallbreaker"],
    moves: [SETUP],
    leadMoves: [HAZARDS, [MoveId.TAUNT]],
  },
  // Poison, and then wait
  stall: {
    ...BALANCED,
    id: "stall",
    hazards: 1.2,
    setup: 0.7,
    status: 1.5,
    stall: 1.5,
    caution: 1.3,
    setupRisk: 0.25,
    roles: ["Bulky Support", "Bulky Setup", "Bulky Attacker"],
    moves: STALLING,
    leadMoves: [HAZARDS, ...STALLING],
  },
  // Always the right Pokemon in front
  pivot: {
    ...BALANCED,
    id: "pivot",
    pivot: 1.5,
    setup: 0.8,
    roles: ["AV Pivot", "Fast Support", "Bulky Attacker", "Fast Attacker", "Wallbreaker"],
    moves: [PIVOTS],
    leadMoves: [],
  },
  rain: createWeatherStyle("rain", WeatherType.RAIN, MoveId.RAIN_DANCE),
  sun: createWeatherStyle("sun", WeatherType.SUNNY, MoveId.SUNNY_DAY),
  sand: createWeatherStyle("sand", WeatherType.SANDSTORM, MoveId.SANDSTORM),
  snow: createWeatherStyle("snow", WeatherType.SNOW, MoveId.SNOWSCAPE),
};

/** From this many badges on, bosses set hazards. That is when the TM Shop opens, which always has Defog. */
export const HAZARD_BADGES = 4;

/** A playstyle as somebody plays it who the player meets with this many badges. */
export function getStyle(id: PlaystyleId, badges: number): Playstyle {
  const style = PLAYSTYLES[id];
  return badges >= HAZARD_BADGES ? style : { ...style, leadMoves: style.leadMoves.filter(list => list !== HAZARDS) };
}

/** What a member of the team should know, one of each list. */
export function getWantedMoves({ moves, leadMoves }: Playstyle, isLead: boolean): readonly (readonly MoveId[])[] {
  return isLead && leadMoves.length > 0 ? leadMoves : moves;
}

/** The ways in which a specialist of a type may play. Which one it is differs from run to run. */
export const PLAYSTYLES_BY_TYPE: Readonly<Partial<Record<PokemonType, readonly PlaystyleId[]>>> = {
  [PokemonType.NORMAL]: ["balanced", "stall", "pivot"],
  [PokemonType.FIGHTING]: ["hyperOffense", "pivot"],
  [PokemonType.FLYING]: ["pivot", "rain", "hyperOffense"],
  [PokemonType.POISON]: ["stall", "hyperOffense"],
  [PokemonType.GROUND]: ["sand", "hyperOffense"],
  [PokemonType.ROCK]: ["sand", "hyperOffense"],
  [PokemonType.BUG]: ["pivot", "hyperOffense"],
  [PokemonType.GHOST]: ["stall", "hyperOffense"],
  [PokemonType.STEEL]: ["stall", "pivot"],
  [PokemonType.FIRE]: ["sun", "hyperOffense"],
  [PokemonType.WATER]: ["rain", "stall"],
  [PokemonType.GRASS]: ["sun", "stall"],
  [PokemonType.ELECTRIC]: ["pivot", "hyperOffense"],
  [PokemonType.PSYCHIC]: ["hyperOffense", "stall"],
  [PokemonType.ICE]: ["snow", "hyperOffense"],
  [PokemonType.DRAGON]: ["hyperOffense", "balanced"],
  [PokemonType.DARK]: ["hyperOffense", "pivot"],
  [PokemonType.FAIRY]: ["stall", "hyperOffense"],
};
/** For bosses who do not keep to a type. */
export const FREE_PLAYSTYLES: readonly PlaystyleId[] = ["balanced", "hyperOffense", "pivot", "rain", "sand", "stall"];

interface WeatherUse {
  setters: readonly AbilityId[];
  /** Doubles the speed. */
  speedAbility: AbilityId;
  abilities: readonly AbilityId[];
  /** Moves that get better in it, besides those of the strengthened type. */
  moves: readonly MoveId[];
  strongType?: PokemonType;
  weakType?: PokemonType;
  /** Pokemon of this type get tougher. */
  toughType?: PokemonType;
  /** Everybody but these takes damage every turn. */
  unharmedTypes?: readonly PokemonType[];
}

const SNOW: WeatherUse = {
  setters: [AbilityId.SNOW_WARNING],
  speedAbility: AbilityId.SLUSH_RUSH,
  abilities: [AbilityId.SLUSH_RUSH, AbilityId.ICE_BODY, AbilityId.SNOW_CLOAK],
  moves: [MoveId.BLIZZARD, MoveId.AURORA_VEIL],
  toughType: PokemonType.ICE,
};

export const WEATHER_USES: Readonly<Partial<Record<WeatherType, WeatherUse>>> = {
  [WeatherType.RAIN]: {
    setters: [AbilityId.DRIZZLE],
    speedAbility: AbilityId.SWIFT_SWIM,
    abilities: [AbilityId.SWIFT_SWIM, AbilityId.RAIN_DISH, AbilityId.HYDRATION, AbilityId.DRY_SKIN],
    moves: [MoveId.THUNDER, MoveId.HURRICANE],
    strongType: PokemonType.WATER,
    weakType: PokemonType.FIRE,
  },
  [WeatherType.SUNNY]: {
    setters: [AbilityId.DROUGHT],
    speedAbility: AbilityId.CHLOROPHYLL,
    abilities: [AbilityId.CHLOROPHYLL, AbilityId.SOLAR_POWER, AbilityId.FLOWER_GIFT, AbilityId.PROTOSYNTHESIS],
    moves: [MoveId.SOLAR_BEAM, MoveId.SOLAR_BLADE, MoveId.GROWTH],
    strongType: PokemonType.FIRE,
    weakType: PokemonType.WATER,
  },
  [WeatherType.SANDSTORM]: {
    setters: [AbilityId.SAND_STREAM],
    speedAbility: AbilityId.SAND_RUSH,
    abilities: [AbilityId.SAND_RUSH, AbilityId.SAND_FORCE, AbilityId.SAND_VEIL],
    moves: [MoveId.SHORE_UP],
    toughType: PokemonType.ROCK,
    unharmedTypes: [PokemonType.ROCK, PokemonType.GROUND, PokemonType.STEEL],
  },
  [WeatherType.SNOW]: SNOW,
  [WeatherType.HAIL]: SNOW,
};
