/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getGenderColor, getGenderSymbol } from "#data/gender";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import type { PlayerPokemon } from "#field/pokemon";
import { addPokemonIcon, getItemFrame } from "#pokelocke/ui/icons";
import { getHeldItem } from "#pokelocke/ui/team-column";
import { addTextObject } from "#ui/text";
import { getLocalizedSpriteKey } from "#utils/common";

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PartyCardState {
  isSelected?: boolean;
  /** Whether the Pokemon was picked and is waiting for something, like an item or a new place. */
  isPicked?: boolean;
  /** A word or two at the foot of a wide card. */
  tag?: string | undefined;
}

const COLUMNS = 2;
/** Cards narrower than this leave out what does not fit. */
const WIDE = 100;
const SMALL = { x: 3, y: 21, width: 57, height: 36, spacingX: 58.5, spacingY: 39, stagger: 3 };

/** Where the small cards go on screens that have the party on the left. The second column sits a little lower. */
export function getSmallCardArea(index: number): Area {
  const { x, y, width, height, spacingX, spacingY, stagger } = SMALL;
  const column = index % COLUMNS;
  return {
    x: x + column * spacingX,
    y: y + Math.floor(index / COLUMNS) * spacingY + column * stagger,
    width,
    height,
  };
}

/** The slanted plate that a card is drawn on. The slices are those of `party_card` in `generate_skin.py`. */
export function createPlate({ x, y, width, height }: Area, state = ""): Phaser.GameObjects.NineSlice {
  return globalScene.add
    .nineslice(x, y, "pokelocke_skin", `pokelocke_card${state}`, width, height, 6, 6, 9, 13)
    .setOrigin(0);
}

/** A dark button with a slanted edge. A red cross marks the ones that lead back. */
export function createDarkButton(
  { x, y, width, height }: Area,
  label: string,
  isSelected: boolean,
  hasCross = false,
): Phaser.GameObjects.Container {
  const frame = `pokelocke_dark_button${isSelected ? "_sel" : ""}`;
  const plate = globalScene.add.nineslice(0, 0, "pokelocke_skin", frame, width, height, 5, 6, 5, 6).setOrigin(0);
  const container = globalScene.add.container(x, y, plate);
  const right = width - (hasCross ? 14 : 0);
  const text = addTextObject(right / 2, height / 2 - 0.5, label, TextStyle.MESSAGE, { fontSize: "56px" });
  container.add(shrinkToFit(text.setOrigin(0.5), right - 8));
  if (hasCross) {
    container.add(globalScene.add.image(width - 11, height / 2, "pokelocke_skin", "pokelocke_cross"));
  }
  return container;
}

/** Squeeze a line of text that is too long, such as a long nickname. */
export function shrinkToFit(text: Phaser.GameObjects.Text, width: number): Phaser.GameObjects.Text {
  return text.displayWidth > width ? text.setScale((text.scaleX * width) / text.displayWidth, text.scaleY) : text;
}

/** A party member as in the menus of the fifth generation. Works at any width from that of the small cards up. */
export function createPartyCard(
  area: Area,
  pokemon: PlayerPokemon,
  { isSelected = false, isPicked = false, tag }: PartyCardState = {},
): Phaser.GameObjects.Container {
  const { x, y, width, height } = area;
  const isWide = width >= WIDE;
  const isFainted = pokemon.isFainted();
  const state = `${isPicked ? "_swap" : isFainted ? "_fnt" : ""}${isSelected ? "_sel" : ""}`;
  const card = globalScene.add.container(x, y, createPlate({ ...area, x: 0, y: 0 }, state));
  const label = (left: number, middle: number, content: string, size: number) => {
    const text = addTextObject(left, middle, content, TextStyle.MESSAGE, { fontSize: `${size}px` }).setOrigin(0, 0.5);
    card.add(text);
    return text;
  };

  const icon = addPokemonIcon(isWide ? 21 : 12, isWide ? 14 : 11, pokemon).setScale(isWide ? 1 : 0.75);
  if (isFainted) {
    icon.setTint(0xa0a0a8);
  }
  card.add(icon);
  const heldItem = getHeldItem(pokemon);
  if (heldItem) {
    const [itemX, itemY, scale] = isWide ? [34, 23, 0.45] : [19, 19, 0.34];
    card.add(globalScene.add.image(itemX, itemY, "items", getItemFrame(heldItem)).setScale(scale));
  }

  const left = isWide ? 42 : 23;
  const right = width - (isWide ? 7 : 4);
  const top = isWide ? 9.5 : 8.5;
  shrinkToFit(label(left, top, pokemon.getNameToRender(), isWide ? 66 : 46), right - left - (isWide ? 9 : 0));
  card.add(createThinHpBar(left, isWide ? 18 : 15, right - left, pokemon.getHpRatio(true), isWide));

  const foot = height - (isWide ? 8 : 7.5);
  const small = isWide ? 54 : 42;
  const level = label(isWide ? 7 : 4, foot, `Lv.${pokemon.level}`, small);
  const gender = isWide ? label(right, top, "", 66).setOrigin(1, 0.5) : label(5 + level.displayWidth, foot, "", 42);
  gender
    .setText(getGenderSymbol(pokemon.gender))
    .setColor(getGenderColor(pokemon.gender))
    .setShadowColor(getGenderColor(pokemon.gender, true));
  label(right, foot, `${pokemon.hp}/${pokemon.getMaxHp()}`, isWide ? 66 : 44).setOrigin(1, 0.5);

  const statusEffect = isFainted ? StatusEffect.FAINT : pokemon.status?.effect;
  if (statusEffect) {
    // On a small card there is only room for it instead of the level.
    level.setVisible(isWide);
    gender.setVisible(isWide);
    const frame = StatusEffect[statusEffect].toLowerCase();
    const badge = globalScene.add.image(isWide ? 45 : 14, foot, getLocalizedSpriteKey("statuses"), frame);
    card.add(badge.setScale(isWide ? 0.9 : 0.8));
  } else if (tag && isWide) {
    label(42, foot, tag, 48).setColor("#78e8e8");
  }
  return card;
}

/** A thin line of HP with its label in front. */
function createThinHpBar(x: number, y: number, width: number, ratio: number, hasLabel: boolean) {
  const rectangle = (left: number, top: number, w: number, h: number, color: number) =>
    globalScene.add.rectangle(left, top, w, h, color).setOrigin(0);
  const [light, dark] = ratio > 0.5 ? [0x63ff63, 0x18c621] : ratio > 0.25 ? [0xffe640, 0xd0a010] : [0xff6850, 0xc02828];
  const start = hasLabel ? 11 : 0;
  const track = width - start - 2;
  const fill = ratio > 0 ? Math.max(track * ratio, 1) : 0;
  const bar = globalScene.add.container(x, y, [
    rectangle(start, 0, width - start, 4, 0x101018),
    rectangle(start + 1, 1, fill, 1, light),
    rectangle(start + 1, 2, fill, 1, dark),
  ]);
  if (hasLabel) {
    bar.add(addTextObject(0, 1.5, "HP", TextStyle.MESSAGE, { fontSize: "44px" }).setOrigin(0, 0.5));
  }
  return bar;
}
