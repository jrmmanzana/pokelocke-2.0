import { paintSkin } from "#pokelocke/ui/professor-picture";
import { expect, it } from "vitest";

it("only changes the skin of the professor", () => {
  const [skin, coat, hair, clear] = [
    [255, 214, 189, 255],
    [255, 255, 255, 255],
    [41, 41, 66, 255],
    [0, 0, 0, 0],
  ];
  const pixels = new Uint8ClampedArray([...skin, ...coat, ...hair, ...clear]);
  paintSkin(pixels);
  expect([...pixels.slice(0, 4)]).not.toEqual(skin);
  expect(pixels[3]).toBe(255);
  expect([...pixels.slice(4)]).toEqual([...coat, ...hair, ...clear]);
});
