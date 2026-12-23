/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";
import type { PokelockeScreen } from "#pokelocke/ui/screen";
import { UiHandler } from "#ui/ui-handler";
import type { Hotspot } from "#ui/utils/hotspots";

/** Passes input on to whichever Pokelocke screen is open. */
export class PokelockeScreenUiHandler extends UiHandler {
  public screen: PokelockeScreen<any> | null = null;

  constructor() {
    super(UiMode.POKELOCKE_SCREEN);
  }

  public override setup(): void {}

  public override show(args: any[]): boolean {
    super.show(args);
    const messageHandler = this.getUi().getMessageHandler();
    messageHandler.clearText();
    // A message that was still being typed goes on until it is complete, so clearing it is not enough.
    messageHandler.message.setVisible(false);
    messageHandler.bg.setVisible(false);
    messageHandler.commandWindow.setVisible(false);
    return true;
  }

  public override clear(): void {
    super.clear();
    const messageHandler = this.getUi().getMessageHandler();
    messageHandler.bg.setVisible(true);
    messageHandler.clearText();
    messageHandler.message.setVisible(true);
  }

  public override processInput(button: Button): boolean {
    const success = this.screen?.processInput(button) ?? false;
    if (success) {
      this.getUi().playSelect();
    }
    return success;
  }

  public override get wheelStep(): number {
    return this.screen?.isScrollable ? 50 : super.wheelStep;
  }

  public override processWheel(x: number, y: number, steps: number): boolean {
    if (!this.screen?.isWaiting || !this.screen.isScrollable) {
      return false;
    }
    this.screen.scrollBy(steps);
    // The rows moved, so the mouse now points at another one.
    this.processHover(x, y);
    return true;
  }

  public override startDrag(x: number, y: number): boolean {
    return !!this.screen?.isWaiting && this.screen.startDrag(x, y);
  }

  public override drag(x: number, y: number): void {
    this.screen?.drag(x, y);
  }

  public override endDrag(position?: { x: number; y: number }): void {
    if (this.screen?.endDrag(position)) {
      this.getUi().playSelect();
    }
  }

  public override getHotspots(): Hotspot[] {
    return this.screen?.isWaiting ? this.screen.getHotspots() : [];
  }
}
