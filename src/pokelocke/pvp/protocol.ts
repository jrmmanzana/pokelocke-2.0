/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Gender } from "#data/gender";
import type { TerrainType } from "#data/terrain";
import type { AbilityId } from "#enums/ability-id";
import type { BattlerIndex } from "#enums/battler-index";
import type { BiomeId } from "#enums/biome-id";
import type { FieldPosition } from "#enums/field-position";
import type { ChargeAnim, CommonAnim } from "#enums/move-anims-common";
import type { MoveId } from "#enums/move-id";
import type { PokeballType } from "#enums/pokeball";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { StatusEffect } from "#enums/status-effect";
import type { WeatherType } from "#enums/weather-type";
import type { SeenPokemon } from "#pokelocke/run/run-state";
import type { DamageResult } from "#types/damage-result";

/** Raise this whenever the messages change, so that an old page is told to reload. */
export const PVP_VERSION = 15;

/** Whether the friend plays the opponents, or fights on the same side. */
export type RoomMode = "boss" | "coop";

/** The same, or a room for those who only watch. Runs know nothing about that one. */
export type RoomKind = RoomMode | "watch";

/** What anybody can see of a Pokemon in battle. */
export interface PokemonView {
  id: number;
  name: string;
  speciesId: SpeciesId;
  formIndex: number;
  gender: Gender;
  shiny: boolean;
  variant: number;
  level: number;
  /** From 0 to 1. */
  hpRatio: number;
  status: StatusEffect;
  types: PokemonType[];
  /** Stat stages from Attack to Evasion. */
  stages: number[];
  /** The type it has Terastallized into, if it has. */
  tera: PokemonType | null;
  ball: PokeballType;
  position: FieldPosition;
  /** Underground or up in the air, for example. */
  isHidden: boolean;
}

/** A Pokemon of the main player. Everything here has been seen in this battle. */
export interface FoeView extends PokemonView {
  battlerIndex: BattlerIndex;
  movesShown: MoveId[];
  ability: AbilityId | null;
}

export interface MoveView {
  id: MoveId;
  pp: number;
  maxPp: number;
}

/** A Pokemon of the boss player, who knows everything about it. */
export interface OwnView extends PokemonView {
  /** Where it stands: 0 or 1, or `null` on the bench. */
  slot: number | null;
  /** Whether it belongs to the friend, who fights on the same side. */
  isAllys?: boolean;
  hp: number;
  maxHp: number;
  moves: MoveView[];
  ability: AbilityId;
  items: string[];
}

export interface BattleView {
  trainer: string;
  place: string;
  biome: BiomeId;
  turn: number;
  /** The game speed of the main player. */
  speed: number;
  /** The time of day, from 0 to 39. */
  hour: number;
  isDouble: boolean;
  weather: WeatherType;
  terrain: TerrainType;
  foes: FoeView[];
  own: OwnView[];
  /** What the friend on the same side is about to do. Missing if there is none. */
  allyPlan?: string;
}

export interface MoveOption {
  /** Position in the moveset, or -1 for Struggle. */
  index: number;
  /** Why the move cannot be picked, or an empty string if it can. */
  problem: string;
  /** The targets to choose from. Each entry is hit as a whole. */
  targets: BattlerIndex[][];
}

export interface BallOption {
  ball: PokeballType;
  count: number;
}

export interface Question {
  speaker: string;
  /** Names of the trainer sprites, two at most. */
  sprites: readonly string[];
  /** What was said before, one page at a time. */
  before?: readonly string[];
  text: string;
  options: Answer[];
}

export interface Answer {
  label: string;
  description?: string;
  /** Short text on the right, such as a price. */
  detail?: string;
  /** Frame in the `items` atlas. */
  icon?: string;
  species?: SpeciesId;
  type?: PokemonType;
  dimmed?: boolean;
}

/** What two friends have found, and who wants what. */
export interface LootView {
  items: { itemId: string; quantity: number; isMine: boolean; isTheirs: boolean }[];
  /** Whether whoever sees this has confirmed. */
  isReady: boolean;
  isFriendReady: boolean;
  isFriendHere: boolean;
}

/** Something to do in town, for a friend on the same side. */
export interface Menu {
  title: string;
  /** Whether there is no menu to go back to from here. */
  isRoot: boolean;
  /** Which tab is open at first. */
  tab: number;
  /** Which entry of that tab the cursor is on. */
  cursor: number;
  tabs: MenuTab[];
  /** Text in the top-right corner. */
  status: string;
  /** Who all of this is about, if it is about somebody. */
  portrait?: SpeciesView;
}

export interface MenuTab {
  name: string;
  /** Frame in the `items` atlas. */
  icon: string;
  /** Shown instead of a list without entries. */
  empty: string;
  entries: MenuEntry[];
}

export interface SpeciesView {
  id: SpeciesId;
  look: { female: boolean; formIndex: number; shiny: boolean; variant: number };
}

export interface MenuEntry {
  label: string;
  description: string;
  detail?: string;
  /** Frame in the `items` atlas. */
  icon?: string;
  species?: SpeciesView;
  dimmed?: boolean;
}

/** A decision of the boss player. */
export interface BossAsk {
  id: string;
  /** Which of their Pokemon this is about. */
  slot: number;
  /** Empty if somebody has to come in. */
  moves: MoveOption[];
  /** Ids of the Pokemon that can come in. */
  switches: number[];
  /** Balls that can be thrown at a wild Pokemon. Only for a friend on the same side. */
  balls?: BallOption[];
  /** Set if this is about the first Pokemon of a run, which has to differ from the one that is taken. */
  starter?: { taken: SpeciesId | null };
  /** Set if this is what somebody on the road wants to know. */
  question?: Question;
  /** Set if this is about what to do in town. */
  menu?: Menu;
  /** Set if this is about sharing what the two have found. */
  loot?: LootView;
}

export type BossChoice =
  | { kind: "move"; index: number; targets: BattlerIndex[] }
  | { kind: "switch"; pokemonId: number }
  | { kind: "ball"; ball: PokeballType }
  | { kind: "answer"; index: number }
  /** An entry of a menu, or `null` to go back. When sharing, something on the pile, or `null` to confirm. */
  | { kind: "entry"; tab: number; index: number | null }
  | { kind: "starter"; speciesId: SpeciesId; abilityIndex: number; isShiny?: boolean };

/** Somebody on a team that the boss player puts together. */
export interface MemberView {
  speciesId: SpeciesId;
  name: string;
  formIndex: number;
  gender: Gender;
  level: number;
  types: PokemonType[];
  /** From HP to Speed. */
  stats: number[];
  ability: AbilityId;
  moves: MoveId[];
  itemId: string | null;
  /** The type it Terastallizes into, if it does. */
  tera: PokemonType | null;
  /** Moves that it could know instead. Empty where nothing can be changed. */
  learnable: MoveId[];
}

/** Which team something is for. The two must never be mixed up. */
export type BossTeam = "gym" | "champion";

/** One of three joins a team. */
export interface DraftJob {
  kind: "draft";
  id: string;
  team: BossTeam;
  title: string;
  /** The type of the gym. */
  type: PokemonType | null;
  options: MemberView[];
  /** Whoever has been picked for the team before. */
  picked: MemberView[];
  /** How many Pokemon the team will have. */
  size: number;
}

/** One of three items for whoever has just joined a team. */
export interface ItemJob {
  kind: "item";
  id: string;
  team: BossTeam;
  title: string;
  type: PokemonType | null;
  member: MemberView;
  /** What it holds already comes first. */
  options: string[];
}

/** The last touches to a team before its battle. */
export interface PrepJob {
  kind: "prep";
  id: string;
  team: BossTeam;
  title: string;
  type: PokemonType | null;
  /** Ace last for a gym, and first for the Champion. */
  members: MemberView[];
  /** How many of them can come along. */
  size: number;
  /** How many of them come out first. */
  leads: number;
}

export type BossJob = DraftJob | ItemJob | PrepJob;

/** Everybody who has joined a team so far. Their moves can be changed until the battle begins. */
export interface RosterView {
  team: BossTeam;
  title: string;
  type: PokemonType | null;
  members: MemberView[];
}

export interface MoveEdit {
  member: number;
  slot: number;
  moveId: MoveId;
}

/** How far the boss player has got. */
export type BossWork =
  | { kind: "draft"; index: number }
  | { kind: "item"; index: number }
  /** @param order - Who comes along, by their place among the members. The first of them leads */
  | { kind: "prep"; order: number[]; edits: MoveEdit[] };

/** A Pokemon of the main player, as far as the boss player knows it. */
export type NoteView = Omit<SeenPokemon, "pokemonId"> & { isGone: boolean };

export interface TeamView {
  title: string;
  type: PokemonType | null;
  members: { speciesId: SpeciesId; formIndex: number; gender: Gender; name: string }[];
  size: number;
}

/** How the run is going. */
export interface RunView {
  badges: number;
  /** How many Pokemon the main player has lost. */
  fallen: number;
  gym: TeamView | null;
  champion: TeamView;
  /** Everybody that was seen in battle, most recent first. */
  notes: NoteView[];
}

/** Something to see or hear, at the moment it happens to the main player. */
export type Cue =
  | { kind: "move"; move: MoveId; user: BattlerIndex; target: BattlerIndex; onSubstitute: boolean }
  | { kind: "charge"; charge: ChargeAnim; move: MoveId; user: BattlerIndex }
  | { kind: "common"; anim: CommonAnim; user: BattlerIndex; target: BattlerIndex }
  | { kind: "hit"; target: BattlerIndex; result: DamageResult; isFlashing: boolean }
  | { kind: "stats"; target: BattlerIndex; isUp: boolean }
  | { kind: "faint"; target: BattlerIndex }
  | { kind: "ability"; user: BattlerIndex; ability: string; isPassive: boolean };

/** The team that beat the Champion, and how many Pokemon were lost on the way. */
export interface CoopWin {
  team: SpeciesId[];
  losses: number;
}

/** What a run for two unlocks for later runs. */
export interface Spoils {
  /** Which run it is */
  run: string;
  /** The friend's first Pokemon */
  starter: SpeciesId;
  caught: SpeciesId[];
  win: CoopWin | null;
}

/** The screen of the player at some point. */
export interface PictureView {
  /** As a data URL */
  data: string;
}

export type HostMessage =
  /** @param session - Different every time the room is opened, for example after the page was loaded again */
  | { t: "welcome"; version: number; mode: RoomKind; session: string }
  /** Somebody else already plays the bosses. */
  | { t: "full" }
  /** Not in a trainer battle. */
  | { t: "scene"; text: string }
  /** Whoever runs the game has closed the room, for now or because the run is over. */
  | { t: "closed"; isOver: boolean }
  | { t: "battle"; view: BattleView }
  /** What the screen of the player looks like, for those who watch. */
  | { t: "picture"; picture: PictureView }
  | { t: "text"; text: string }
  | { t: "cue"; cue: Cue }
  | { t: "ask"; ask: BossAsk }
  | { t: "run"; run: RunView }
  | { t: "spoils"; spoils: Spoils }
  | { t: "rosters"; rosters: RosterView[] }
  /** @param work - What this side has already heard about it */
  | { t: "job"; job: BossJob; work: BossWork }
  /** Time is running out, because the main player is done. */
  | { t: "clock"; id: string; seconds: number; reason: string }
  /** The decision has been made, by the boss player or by the computer. */
  | { t: "taken"; id: string }
  | { t: "ping" };

export type GuestMessage =
  | { t: "hello"; version: number }
  | { t: "choice"; id: string; choice: BossChoice }
  | { t: "work"; id: string; work: BossWork; isDone: boolean }
  /** All the moves that somebody on a team should know from now on */
  | { t: "moves"; team: BossTeam; speciesId: SpeciesId; moves: MoveId[] }
  /** The friend has left on purpose. */
  | { t: "bye" }
  | { t: "ping" };

export type PvpMessage = HostMessage | GuestMessage;
