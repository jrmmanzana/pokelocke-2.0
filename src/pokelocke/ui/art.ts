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
import martUrl from "../assets/mart.png?no-inline";
import memorialUrl from "../assets/memorial.png?no-inline";
import openBagUrl from "../assets/open-bag.png?no-inline";
import pcUrl from "../assets/pc.png?no-inline";
import pinUrl from "../assets/pin.png?no-inline";
import placesUrl from "../assets/places.png?no-inline";
import centerUrl from "../assets/pokemon-center.png?no-inline";
import roadUrl from "../assets/road.png?no-inline";
import stopsUrl from "../assets/stops.png?no-inline";
import townUrl from "../assets/town.png?no-inline";
import skinLayout from "../assets/ui-skin.json";
import skinUrl from "../assets/ui-skin.png?no-inline";

/** Pokelocke's own images by texture key. See `scripts/pokelocke/generate_art.py`. */
const POKELOCKE_ART: Readonly<Record<string, string>> = {
  pokelocke_logo: logoUrl,
  pokelocke_town: townUrl,
  pokelocke_road: roadUrl,
  pokelocke_center: centerUrl,
  pokelocke_mart: martUrl,
  pokelocke_mall: mallUrl,
  pokelocke_pc: pcUrl,
  pokelocke_pin: pinUrl,
  pokelocke_gate: gateUrl,
  pokelocke_gym: gymUrl,
  pokelocke_hideout: hideoutUrl,
  pokelocke_league: leagueUrl,
  pokelocke_bag: bagUrl,
  pokelocke_open_bag: openBagUrl,
  pokelocke_memorial: memorialUrl,
  pokelocke_items: itemIconsUrl,
  pokelocke_skin: skinUrl,
};

/** Frames of `item-icons.png`, from left to right. They come from Pokemon Showdown and PokeAPI. */
const EXTRA_ITEM_FRAMES = [
  "life_orb",
  "choice_band",
  "assault_vest",
  "rocky_helmet",
  "z_crystal",
  "antidote",
  "paralyze_heal",
  "awakening",
  "burn_heal",
  "ice_heal",
] as const;
const ITEM_FRAME_SIZE = 32;

/** Add our item icons to the engine's item atlas, so that they work wherever its own icons do. */
export function extendItemAtlas(textures: Phaser.Textures.TextureManager): void {
  const atlas = textures.get("items");
  const sourceIndex = atlas.source.push(textures.get("pokelocke_items").source[0]) - 1;
  EXTRA_ITEM_FRAMES.forEach((name, index) => {
    atlas.add(name, sourceIndex, index * ITEM_FRAME_SIZE, 0, ITEM_FRAME_SIZE, ITEM_FRAME_SIZE);
  });
}

/**
 * Draw the engine's windows, HP boxes and party slots with our own art, wherever they are used.
 * Each piece has the layout of the texture it replaces, so only the image behind the frames has to change.
 * The HP boxes are the exception: they are wider, to reach the edge of the screen.
 * See `scripts/pokelocke/generate_skin.py`.
 */
export function applySkin(textures: Phaser.Textures.TextureManager): void {
  const ownTexture = textures.get("pokelocke_skin");
  const skin = ownTexture.source[0];
  for (const [key, [x, y, width, height]] of Object.entries(skinLayout)) {
    if (!textures.exists(key)) {
      // A piece that the engine has no counterpart for
      ownTexture.add(key, 0, x, y, width, height);
      continue;
    }
    const texture = textures.get(key);
    texture.source[0] = skin;
    if (key.startsWith("pbinfo_") && !key.includes("_type")) {
      const frame = texture.get();
      frame.source = skin;
      frame.setSize(width, height, x, y);
      continue;
    }
    for (const frame of Object.values(texture.frames as Record<string, Phaser.Textures.Frame>)) {
      if (frame.source !== skin) {
        frame.source = skin;
        frame.cutX += x;
        frame.cutY += y;
        frame.updateUVs();
      }
    }
  }
}

/** Pieces of which the engine also has a version that looks like the handheld games. */
const CLASSIC_PIECES =
  /^(numbers|numbers_red|party_(slot|slot_main|slot_main_short|cancel|pb)|cursor|prompt|overlay_hp|overlay_hp_boss|pbinfo_stat_numbers|(overlay_lv|overlay_hp_label|overlay_hp_label_boss|overlay_exp_label|pbinfo_stat)(_[a-zA-Z-]+)?)$/;
const CLASSIC_SUFFIX = "_legacy";

/** Our windows and HP boxes are light, so digits, labels and cursors have to be dark whatever theme is set. */
export function applyClassicPieces(textures: Phaser.Textures.TextureManager): void {
  for (const key of textures.getTextureKeys()) {
    const classicKey = `${key}${CLASSIC_SUFFIX}`;
    if (key.endsWith(CLASSIC_SUFFIX) || !CLASSIC_PIECES.test(key) || !textures.exists(classicKey)) {
      continue;
    }
    const classic = textures.get(classicKey);
    const texture = textures.get(key);
    texture.source[0] = classic.source[0];
    for (const [name, frame] of Object.entries(texture.frames as Record<string, Phaser.Textures.Frame>)) {
      const { cutX, cutY, cutWidth, cutHeight } = classic.has(name) ? classic.get(name) : classic.get();
      frame.source = classic.source[0];
      frame.setSize(cutWidth, cutHeight, cutX, cutY);
    }
  }
}

export function loadPokelockeArt(load: Phaser.Loader.LoaderPlugin): void {
  for (const [key, url] of Object.entries(POKELOCKE_ART)) {
    load.image(key, url);
  }
  load.spritesheet("pokelocke_places", placesUrl, { frameWidth: 30, frameHeight: 26 });
  load.spritesheet("pokelocke_stops", stopsUrl, { frameWidth: 11, frameHeight: 11 });
}
