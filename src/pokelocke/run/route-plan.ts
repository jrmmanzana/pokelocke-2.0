/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { EncounterKind } from "#pokelocke/run/run-node";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";

/** Where a route is in the run, and what is on it besides its catch. */
export interface RouteSpot {
  number: number;
  /** Badges the player has by then. */
  badges: number;
  /** How many routes there are since the last town. */
  position: number;
  /** Trainers who cannot be avoided. */
  trainers: number;
  /** Whether the first of them is a grunt of the evil team. */
  hasGrunt: boolean;
  encounter: EncounterKind;
}

const NORMAL_LENGTH = 2;
const SHORT_STRETCHES = 2;
const LONG_STRETCHES = 2;
/** The first stretch is always a normal one, so that everybody gets to catch something before gym 1. */
const FIRST_SHORT_STRETCH = 1;
/** Nobody has the team for a long one before this many badges. */
const FIRST_LONG_STRETCH = 2;
/** The evil team has just thinned out the party. */
const STRETCH_AFTER_HIDEOUT = 4;

/** This many routes have two trainers, and as many have none, so that the average stays at one. */
const UNUSUAL_ROUTES = 3;
/** Leaves at least one route to breathe on even the longest stretch. */
const MAX_TRAINERS_PER_STRETCH = 4;
/** The grunt attacks on the way to the gym after this many badges. */
export const GRUNT_BADGES = 2;

/** The professor waits at the end of the second route, just before gym 1. */
const PROFESSOR_ROUTE = 2;
/** Before this many badges, hardly anyone has two Pokemon to spare for a double battle. */
const FIRST_DUO_BADGE = 2;
const DUOS = 3;
/** Trainers who offer a battle, pairs included. Everyone else just wants to talk. */
const TRAINER_ENCOUNTERS = [9, 10];
const FIRST_FAVOR_BADGE = 1;
/** Whoever was helped shows up again this many routes later. */
export const FAVOR_DELAY = 2;
/** Far enough apart that the first favor is over before the next one comes up. */
const FAVOR_SPACING = 4;

/** Number of routes before each gym. */
function planStretches(picker: SeededPicker, gyms: number): number[] {
  const lengths = new Array<number>(gyms).fill(NORMAL_LENGTH);
  const stretches = lengths.map((_, index) => index);
  const long = picker.pickUnique(
    stretches.filter(index => index >= FIRST_LONG_STRETCH),
    LONG_STRETCHES,
  );
  const short = picker.pickUnique(
    stretches.filter(index => index >= FIRST_SHORT_STRETCH && index !== STRETCH_AFTER_HIDEOUT && !long.includes(index)),
    SHORT_STRETCHES,
  );
  for (const index of long) {
    lengths[index]++;
  }
  for (const index of short) {
    lengths[index]--;
  }
  return lengths;
}

type Place = Pick<RouteSpot, "number" | "badges" | "position">;

function planTrainers(picker: SeededPicker, places: readonly Place[]): number[] {
  // The routes before gym 1 have one trainer each, so that nobody arrives there untrained.
  const candidates = places.filter(({ badges }) => badges > 0);
  while (true) {
    const unusual = picker.pickUnique(candidates, UNUSUAL_ROUTES * 2);
    const counts = places.map(place => {
      const index = unusual.indexOf(place);
      return index < 0 ? 1 : index < UNUSUAL_ROUTES ? 2 : 0;
    });
    const totals = new Map<number, number>();
    places.forEach(({ badges }, index) => totals.set(badges, (totals.get(badges) ?? 0) + counts[index]));
    if (totals.get(GRUNT_BADGES)! > 0 && Math.max(...totals.values()) <= MAX_TRAINERS_PER_STRETCH) {
      return counts;
    }
  }
}

function planEncounters(picker: SeededPicker, places: readonly Place[], doubleGymIndex: number): EncounterKind[] {
  const encounters = new Map<Place, EncounterKind>([[places[PROFESSOR_ROUTE - 1], "professor"]]);
  const isFree = (place: Place | undefined) => !!place && !encounters.has(place);

  // One pair is on the way to the double gym, where the player can get a feel for it.
  const [warmUp] = picker.pickUnique(
    places.filter(({ badges }) => badges === doubleGymIndex),
    1,
  );
  encounters.set(warmUp, "duo");
  const duoPlaces = places.filter(place => place.badges >= FIRST_DUO_BADGE && isFree(place));
  for (const place of picker.pickUnique(duoPlaces, DUOS - 1)) {
    encounters.set(place, "duo");
  }

  const favors: number[] = [];
  const wanted = 1 + picker.nextInt(2);
  for (const index of picker.pickUnique([...places.keys()], places.length)) {
    const back = places.at(index + FAVOR_DELAY);
    if (
      favors.length < wanted
      && index + FAVOR_DELAY < places.length
      && places[index].badges >= FIRST_FAVOR_BADGE
      && isFree(places[index])
      && isFree(back)
      && favors.every(other => Math.abs(other - index) >= FAVOR_SPACING)
    ) {
      favors.push(index);
      encounters.set(places[index], "favor");
      // A placeholder that makes way for whoever returns
      encounters.set(back!, "person");
    }
  }

  const trainers = picker.pick(TRAINER_ENCOUNTERS) - DUOS;
  for (const place of picker.pickUnique(places.filter(isFree), trainers)) {
    encounters.set(place, "trainer");
  }
  return places.map(place => encounters.get(place) ?? "person");
}

/** Lay out every route of a run, in order. */
export function planRoutes(picker: SeededPicker, gyms: number, doubleGymIndex: number): RouteSpot[] {
  const places = planStretches(picker, gyms)
    .flatMap((length, badges) => Array.from({ length }, (_, position) => ({ badges, position })))
    .map((place, index) => ({ ...place, number: index + 1 }));
  const trainers = planTrainers(picker, places);
  const encounters = planEncounters(picker, places, doubleGymIndex);
  const gruntRoute = picker.pick(places.filter(({ badges }, index) => badges === GRUNT_BADGES && trainers[index] > 0));
  return places.map((place, index) => ({
    ...place,
    trainers: trainers[index],
    hasGrunt: place === gruntRoute,
    encounter: encounters[index],
  }));
}
