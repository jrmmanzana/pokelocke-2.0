import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import type { UiMode } from "#enums/ui-mode";
import { findHotspot, type Hotspot } from "#ui/utils/hotspots";

/**
 * A basic abstract class to act as a holder and processor for UI elements.
 */
export abstract class UiHandler {
  protected mode: number | null;
  protected cursor = 0;
  public active = false;

  /**
   * @param mode The mode of the UI element. These should be unique.
   */
  constructor(mode: UiMode | null = null) {
    this.mode = mode;
  }

  abstract setup(): void;

  show(_args: any[]): boolean {
    this.active = true;

    return true;
  }

  abstract processInput(button: Button): boolean;

  /** Areas that can be clicked right now. */
  getHotspots(): Hotspot[] {
    return [];
  }

  /** Move the cursor to whatever the mouse points at. */
  processHover(x: number, y: number): void {
    const hotspot = findHotspot(this.getHotspots(), x, y);
    if (hotspot && !hotspot.selected && !hotspot.direct) {
      hotspot.select();
    }
  }

  /**
   * Handle a click, which moves the cursor there and confirms in one go.
   * @returns Whether there was anything to click
   */
  processClick(x: number, y: number): boolean {
    let hotspot = findHotspot(this.getHotspots(), x, y);
    if (!hotspot) {
      return false;
    }
    if (hotspot.direct) {
      hotspot.select();
      this.getUi().playSelect();
      return true;
    }
    if (!hotspot.selected) {
      hotspot.select();
      hotspot = findHotspot(this.getHotspots(), x, y);
    }
    // The cursor may refuse to go there, and then confirming would pick something else.
    if (hotspot?.selected) {
      if (hotspot.confirm) {
        hotspot.confirm();
      } else {
        this.processInput(Button.ACTION);
      }
    }
    return true;
  }

  /** How many pixels the wheel has to turn for each step. One click of a wheel is about 100. */
  get wheelStep(): number {
    return 100;
  }

  /**
   * Scroll a list without moving the cursor away from the mouse.
   * @param _steps - Rows to scroll by; negative is up
   * @returns Whether there is such a list. If not, the wheel works like the arrow keys
   */
  processWheel(_x: number, _y: number, _steps: number): boolean {
    return false;
  }

  /**
   * Take hold of whatever is under the mouse as the button goes down.
   * @returns Whether there is something to drag. If so, the click waits until the button is released
   */
  startDrag(_x: number, _y: number): boolean {
    return false;
  }

  /** Follow the mouse while something is being dragged. */
  drag(_x: number, _y: number): void {}

  /** Let go of what is being dragged. Without a position, it goes back to where it was. */
  endDrag(_position?: { x: number; y: number }): void {}

  getUi() {
    return globalScene.ui;
  }

  getCursor(): number {
    return this.cursor;
  }

  setCursor(cursor: number): boolean {
    const changed = this.cursor !== cursor;
    if (changed) {
      this.cursor = cursor;
    }

    return changed;
  }

  /**
   * Changes the style of the mouse cursor.
   * @see {@link https://developer.mozilla.org/en-US/docs/Web/CSS/cursor}
   * @param cursorStyle cursor style to apply
   */
  protected setMouseCursorStyle(cursorStyle: "pointer" | "default") {
    globalScene.input.manager.canvas.style.cursor = cursorStyle;
  }

  clear() {
    this.active = false;
  }
  /**
   * To be implemented by individual handlers when necessary to free memory
   * Called when {@linkcode BattleScene} is reset
   */
  destroy(): void {}
}
