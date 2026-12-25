/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { Button } from "#enums/buttons";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { waitForFade } from "#pokelocke/ui/menu";
import type { PokelockeScreenUiHandler } from "#ui/pokelocke-screen-ui-handler";
import { addTextObject } from "#ui/text";
import type { Hotspot } from "#ui/utils/hotspots";

const NAME_PREFIX = "pokelocke-screen-";

/** For flat parts of dark screens, to go with the plates of the party menu. */
export const DARK = {
  /** Behind a list or a number. */
  well: 0x1a1832,
  wellLine: 0x50547c,
  row: 0x262a48,
  /** The row that the cursor is on. */
  rowSelected: 0x3c4678,
  title: 0x32375a,
  outline: 0x101018,
} as const;

export function isPokelockeScreenOpen(): boolean {
  return globalScene.ui.list.some(object => object.name?.startsWith(NAME_PREFIX));
}

/**
 * A full-screen Pokelocke menu.
 * It stays visible behind messages and lists until it is closed, so a screen can be asked again and again:
 * {@linkcode ask} hands control to the player and resolves with what they picked.
 */
export abstract class PokelockeScreen<T> {
  /** Origin in the top-left corner of the screen. */
  protected readonly root: Phaser.GameObjects.Container;

  /** Whether it is on the screen, perhaps behind a message. */
  public get isShown(): boolean {
    return !!this.root.scene && this.root.visible;
  }
  /** Holds everything that {@linkcode draw} creates, and is emptied before each redraw. */
  protected readonly layer: Phaser.GameObjects.Container;
  private resolve: ((value: T) => void) | null = null;
  /** The screen that opened this one and still waits for the player itself. It gets control back afterwards. */
  private opener: PokelockeScreen<any> | null = null;

  constructor(name: string) {
    this.root = globalScene.add.container(0, -globalScene.scaledCanvas.height).setName(`${NAME_PREFIX}${name}`);
    this.layer = globalScene.add.container(0, 0);
    // Below every handler, so that messages and lists appear on top, but above screens that are already open.
    const { ui } = globalScene;
    ui.addAt(this.root, ui.list.filter(object => object.name?.startsWith(NAME_PREFIX)).length);
  }

  protected abstract draw(): void;
  public abstract getHotspots(): Hotspot[];
  /** @returns Whether the button did anything */
  protected abstract press(button: Button): boolean;

  /** Whether the screen is waiting for the player. */
  public get isWaiting(): boolean {
    return this.resolve !== null;
  }

  /** Whether the wheel scrolls a list here, through {@linkcode scrollBy}, instead of moving the cursor. */
  public get isScrollable(): boolean {
    return false;
  }

  /** Scroll the list by a number of rows, as far as it goes. */
  public scrollBy(_rows: number): void {}

  /** @returns Whether there is something to drag at this point */
  public startDrag(_x: number, _y: number): boolean {
    return false;
  }

  public drag(_x: number, _y: number): void {}

  /** @returns Whether letting go did anything */
  public endDrag(_position?: { x: number; y: number }): boolean {
    return false;
  }

  /** Redraw everything that depends on game state or on the cursor. */
  public refresh(): void {
    this.layer.removeAll(true);
    this.root.bringToTop(this.layer);
    this.draw();
  }

  /** Redraw after somebody else changed the team, while this player is looking at it. */
  public onTeamChange(): void {
    this.refresh();
  }

  public async ask(): Promise<T> {
    const { ui } = globalScene;
    await waitForFade();
    this.root.add(this.layer);
    this.refresh();
    const handler = ui.handlers[UiMode.POKELOCKE_SCREEN] as PokelockeScreenUiHandler;
    this.opener = handler.screen?.isWaiting ? handler.screen : null;
    handler.screen = this;
    await ui.setMode(UiMode.POKELOCKE_SCREEN);
    ui.resetModeChain();
    return new Promise<T>(resolve => {
      this.resolve = resolve;
    });
  }

  /** Open above every other menu, for screens that have a UI handler of their own. */
  public browse(onDone: (value: T) => void): void {
    this.root.add(this.layer);
    globalScene.ui.bringToTop(this.root);
    this.refresh();
    this.resolve = onDone;
  }

  public processInput(button: Button): boolean {
    return this.isWaiting && this.press(button);
  }

  public close(): void {
    this.resolve = null;
    this.root.destroy(true);
  }

  protected finish(value: T): void {
    const { resolve, opener } = this;
    this.resolve = null;
    this.opener = null;
    if (opener) {
      (globalScene.ui.handlers[UiMode.POKELOCKE_SCREEN] as PokelockeScreenUiHandler).screen = opener;
    }
    resolve?.(value);
  }

  // #region Drawing helpers

  protected add<O extends Phaser.GameObjects.GameObject>(object: O): O {
    this.layer.add(object);
    return object;
  }

  protected text(x: number, y: number, content: string, size = 60, style: TextStyle = TextStyle.WINDOW) {
    return this.add(addTextObject(x, y, content, style, { fontSize: `${size}px` }));
  }

  /** The title of a window or a plate. */
  protected heading(x: number, y: number, content: string, size = 66) {
    return this.text(x, y, content, size).setColor("#78e8e8").setShadowColor("#185868");
  }

  /** Something good to know. */
  protected highlight(x: number, y: number, content: string, size = 60) {
    return this.text(x, y, content, size).setColor("#88f0a8").setShadowColor("#185838");
  }

  /** Text on a dark plate. */
  protected lightText(x: number, y: number, content: string, size = 60) {
    return this.text(x, y, content, size, TextStyle.MESSAGE);
  }

  protected image(x: number, y: number, key: string, frame?: string) {
    return this.add(globalScene.add.image(x, y, key, frame));
  }

  /** A flat panel with a darker outline. */
  protected panel(x: number, y: number, width: number, height: number, fill: number, outline: number) {
    return this.add(globalScene.add.rectangle(x, y, width, height, fill).setOrigin(0).setStrokeStyle(1, outline));
  }

  /** A button-like label that lights up while the cursor is on it. */
  protected button(x: number, y: number, width: number, label: string, selected: boolean) {
    const panel = this.panel(x, y, width, 14, selected ? 0xf8d858 : 0x3878b0, selected ? 0xffffff : 0x203858);
    const text = this.text(x + width / 2, y + 7, label, 54, TextStyle.MESSAGE).setOrigin(0.5);
    if (selected) {
      text.setColor("#302820").setShadowColor("#d0a838");
    }
    return panel;
  }

  // #endregion
}
