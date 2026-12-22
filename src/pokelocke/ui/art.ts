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
import itemIconsUrl from "../assets/item-icons.png?no-inline";
import leagueUrl from "../assets/league.png?no-inline";
import logoUrl from "../assets/logo.png?no-inline";
import mallUrl from "../assets/mall.png?no-inline";
import mapUrl from "../assets/map.png?no-inline";
import martUrl from "../assets/mart.png?no-inline";
import memorialUrl from "../assets/memorial.png?no-inline";
import pcUrl from "../assets/pc.png?no-inline";
import pinUrl from "../assets/pin.png?no-inline";
import centerUrl from "../assets/pokemon-center.png?no-inline";
import stopsUrl from "../assets/stops.png?no-inline";
import townUrl from "../assets/town.png?no-inline";

/** Pokelocke's own images by texture key. See `scripts/pokelocke/generate_art.py`. */
const POKELOCKE_ART: Readonly<Record<string, string>> = {
  pokelocke_logo: logoUrl,
  pokelocke_town: townUrl,
  pokelocke_center: centerUrl,
  pokelocke_mart: martUrl,
  pokelocke_mall: mallUrl,
  pokelocke_pc: pcUrl,
  pokelocke_map: mapUrl,
  pokelocke_pin: pinUrl,
  pokelocke_gate: gateUrl,
  pokelocke_gym: gymUrl,
  pokelocke_hideout: hideoutUrl,
  pokelocke_league: leagueUrl,
  pokelocke_bag: bagUrl,
  pokelocke_memorial: memorialUrl,
  pokelocke_items: itemIconsUrl,
};

/** Frames of `item-icons.png`, from left to right. They come from the item sheet of Pokemon Showdown. */
const EXTRA_ITEM_FRAMES = ["life_orb", "choice_band", "assault_vest", "rocky_helmet", "z_crystal"] as const;
const ITEM_FRAME_SIZE = 32;

/** Add our item icons to the engine's item atlas, so that they work wherever its own icons do. */
export function extendItemAtlas(textures: Phaser.Textures.TextureManager): void {
  const atlas = textures.get("items");
  const sourceIndex = atlas.source.push(textures.get("pokelocke_items").source[0]) - 1;
  EXTRA_ITEM_FRAMES.forEach((name, index) => {
    atlas.add(name, sourceIndex, index * ITEM_FRAME_SIZE, 0, ITEM_FRAME_SIZE, ITEM_FRAME_SIZE);
  });
}

export function loadPokelockeArt(load: Phaser.Loader.LoaderPlugin): void {
  for (const [key, url] of Object.entries(POKELOCKE_ART)) {
    load.image(key, url);
  }
  load.spritesheet("pokelocke_stops", stopsUrl, { frameWidth: 11, frameHeight: 11 });
}
