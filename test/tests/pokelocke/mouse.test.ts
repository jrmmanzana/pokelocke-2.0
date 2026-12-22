import type { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";
import { UiHandler } from "#ui/ui-handler";
import type { Hotspot } from "#ui/utils/hotspots";
import { WheelSteps } from "#ui/utils/wheel-steps";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Two rows on top of each other, a third that cannot be selected, and a tab. */
class RowsUiHandler extends UiHandler {
  public readonly confirmed: number[] = [];
  public readonly openTab = vi.fn();

  constructor() {
    super(UiMode.MESSAGE);
  }

  public override setup(): void {}

  public override processInput(_button: Button): boolean {
    this.confirmed.push(this.cursor);
    return true;
  }

  public override getUi() {
    return { playSelect: vi.fn() } as unknown as ReturnType<UiHandler["getUi"]>;
  }

  public override getHotspots(): Hotspot[] {
    const row = (index: number, select: () => void): Hotspot => ({
      x: 0,
      y: index * 10,
      width: 50,
      height: 10,
      selected: this.cursor === index,
      select,
    });
    return [
      row(0, () => this.setCursor(0)),
      row(1, () => this.setCursor(1)),
      row(2, () => {}),
      { ...row(3, this.openTab), direct: true },
    ];
  }
}

describe("Mouse control", () => {
  let handler: RowsUiHandler;

  beforeEach(() => {
    handler = new RowsUiHandler();
    handler.setCursor(0);
  });

  it("picks with a single click", () => {
    expect(handler.processClick(5, 15)).toBe(true);
    expect(handler.confirmed).toEqual([1]);
  });

  it("only moves the cursor when pointing", () => {
    handler.processHover(5, 15);
    expect(handler.getCursor()).toBe(1);
    expect(handler.confirmed).toEqual([]);
  });

  it("never picks something other than what was clicked", () => {
    expect(handler.processClick(5, 25)).toBe(true);
    expect(handler.processClick(200, 5)).toBe(false);
    expect(handler.confirmed).toEqual([]);
  });

  it("opens tabs on a click, not by pointing at them", () => {
    handler.processHover(5, 35);
    expect(handler.openTab).not.toHaveBeenCalled();
    handler.processClick(5, 35);
    expect(handler.openTab).toHaveBeenCalledOnce();
    expect(handler.confirmed).toEqual([]);
  });
});

describe("Mouse wheel", () => {
  /** Feed movements that come right after each other. */
  const scroll = (wheel: WheelSteps, deltas: number[], stepSize = 50, start = 1000, interval = 16) =>
    deltas.map((delta, index) => wheel.add(delta, stepSize, start + index * interval));

  it("counts every click of a wheel, however small the browser reports it", () => {
    expect(scroll(new WheelSteps(), [100, 100, -100], 100, 0, 300)).toEqual([1, 1, -1]);
    expect(scroll(new WheelSteps(), [53, 53, 53], 100, 0, 300)).toEqual([1, 1, 1]);
    expect(scroll(new WheelSteps(), [100], 50)).toEqual([2]);
  });

  it("adds up the tiny movements of a trackpad", () => {
    const steps = scroll(
      new WheelSteps(),
      Array.from({ length: 50 }, () => 4),
    );
    expect(steps.reduce((total, step) => total + step, 0)).toBe(4);
    expect(Math.max(...steps)).toBe(1);
  });

  it("turns around at once and forgets leftovers after a pause", () => {
    const wheel = new WheelSteps();
    expect(scroll(wheel, [20, 20, -25, -25])).toEqual([0, 0, 0, -1]);
    expect(wheel.add(20, 50, 5000)).toBe(0);
    expect(wheel.add(29, 50, 6000)).toBe(0);
  });

  it("never leaps", () => {
    expect(scroll(new WheelSteps(), [5000])).toEqual([3]);
  });
});
