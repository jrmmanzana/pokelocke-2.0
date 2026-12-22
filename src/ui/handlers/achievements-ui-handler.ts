/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";
import { createAchievementScreen } from "#pokelocke/ui/unlocks";
import { UiHandler } from "#ui/ui-handler";
import type { Hotspot } from "#ui/utils/hotspots";

/** Shows the Pokelocke achievements on top of whichever menu they were opened from. */
export class AchievementsUiHandler extends UiHandler {
  private screen: ReturnType<typeof createAchievementScreen> | null = null;

  constructor() {
    super(UiMode.ACHIEVEMENTS);
  }

  public override setup(): void {}

  public override show(args: any[]): boolean {
    super.show(args);
    this.screen = createAchievementScreen(globalScene.gameData.pokelocke);
    this.screen.browse(() => this.getUi().revertMode());
    return true;
  }

  public override processInput(button: Button): boolean {
    // Nothing can be picked here
    const success = button !== Button.ACTION && (this.screen?.processInput(button) ?? false);
    if (success) {
      this.getUi().playSelect();
    }
    return success;
  }

  public override getHotspots(): Hotspot[] {
    return this.screen?.isWaiting ? this.screen.getHotspots() : [];
  }

  public override clear(): void {
    super.clear();
    this.screen?.close();
    this.screen = null;
  }
}
