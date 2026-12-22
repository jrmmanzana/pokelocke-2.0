/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// `no-inline` keeps these as files: the asset loader would mangle a data URI.
import bagUrl from "../assets/bag.png?no-inline";
import gateUrl from "../assets/gate.png?no-inline";
import gymUrl from "../assets/gym.png?no-inline";
import hideoutUrl from "../assets/hideout.png?no-inline";
import leagueUrl from "../assets/league.png?no-inline";
import logoUrl from "../assets/logo.png?no-inline";
import martUrl from "../assets/mart.png?no-inline";
import memorialUrl from "../assets/memorial.png?no-inline";
import pcUrl from "../assets/pc.png?no-inline";
import centerUrl from "../assets/pokemon-center.png?no-inline";
import townUrl from "../assets/town.png?no-inline";

/** Pokelocke's own images by texture key. See `scripts/pokelocke/generate_art.py`. */
const POKELOCKE_ART: Readonly<Record<string, string>> = {
  pokelocke_logo: logoUrl,
  pokelocke_town: townUrl,
  pokelocke_center: centerUrl,
  pokelocke_mart: martUrl,
  pokelocke_pc: pcUrl,
  pokelocke_gate: gateUrl,
  pokelocke_gym: gymUrl,
  pokelocke_hideout: hideoutUrl,
  pokelocke_league: leagueUrl,
  pokelocke_bag: bagUrl,
  pokelocke_memorial: memorialUrl,
};

export function loadPokelockeArt(load: Phaser.Loader.LoaderPlugin): void {
  for (const [key, url] of Object.entries(POKELOCKE_ART)) {
    load.image(key, url);
  }
}
