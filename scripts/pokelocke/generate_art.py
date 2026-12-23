#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Pokelocke contributors
#
# SPDX-License-Identifier: AGPL-3.0-only
"""Draws Pokelocke's own pixel art. Run from the repository root; needs Pillow."""

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path("src/pokelocke/assets")
INK = (34, 28, 46, 255)
WHITE = (248, 248, 248, 255)
CLEAR = (0, 0, 0, 0)

GLYPHS = {
    "P": ["11110", "11011", "11011", "11110", "11000", "11000", "11000"],
    "O": ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
    "K": ["11011", "11011", "11110", "11100", "11110", "11011", "11011"],
    "E": ["11111", "11000", "11000", "11110", "11000", "11000", "11111"],
    "L": ["11000", "11000", "11000", "11000", "11000", "11000", "11111"],
    "C": ["01111", "11000", "11000", "11000", "11000", "11000", "01111"],
}


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,)


def outline(img, color, diagonal=True):
    """Return the image with a one pixel border around everything opaque."""
    out = img.copy()
    src, dst = img.load(), out.load()
    steps = [(1, 0), (-1, 0), (0, 1), (0, -1)] + ([(1, 1), (-1, 1), (1, -1), (-1, -1)] if diagonal else [])
    for y in range(img.height):
        for x in range(img.width):
            if src[x, y][3] == 0 and any(
                0 <= x + dx < img.width and 0 <= y + dy < img.height and src[x + dx, y + dy][3] for dx, dy in steps
            ):
                dst[x, y] = color
    return out


def lock_ball(size=22):
    """A Poke Ball with a padlock shackle: the Pokelocke mark."""
    img = Image.new("RGBA", (size + 6, size + 14), CLEAR)
    d = ImageDraw.Draw(img)
    cx, top = img.width // 2, 11
    d.arc([cx - 7, 2, cx + 6, 18], 180, 360, fill=(196, 204, 220, 255), width=3)
    d.rectangle([cx - 7, 9, cx - 5, 14], fill=(196, 204, 220, 255))
    d.rectangle([cx + 4, 9, cx + 6, 14], fill=(150, 160, 184, 255))
    box = [cx - size // 2, top, cx + size // 2 - 1, top + size - 1]
    d.ellipse(box, fill=WHITE)
    d.pieslice(box, 180, 360, fill=(226, 58, 62, 255))
    d.arc([box[0] + 2, box[1] + 2, box[2] - 2, box[3] - 2], 200, 250, fill=(255, 150, 140, 255), width=2)
    d.arc(box, 20, 80, fill=(190, 196, 212, 255), width=2)
    mid = top + size // 2
    d.rectangle([box[0], mid - 1, box[2], mid + 1], fill=INK)
    d.ellipse([cx - 4, mid - 4, cx + 3, mid + 3], fill=INK)
    d.ellipse([cx - 3, mid - 3, cx + 2, mid + 2], fill=(250, 206, 84, 255))
    d.rectangle([cx - 1, mid - 1, cx, mid + 1], fill=INK)
    return outline(img, INK)


def logo():
    scale, gap = 4, 3
    width = 9 * 5 * scale + 8 * gap + 16
    img = Image.new("RGBA", (width, 52), CLEAR)
    face = Image.new("RGBA", img.size, CLEAR)
    px = face.load()
    x, y0 = 7, 15
    ball_x = 0
    for i, letter in enumerate("POKELOCKE"):
        if i == 5:
            ball_x = x
        else:
            for gy, row in enumerate(GLYPHS[letter]):
                for gx, bit in enumerate(row):
                    if bit == "1":
                        for sy in range(scale):
                            for sx in range(scale):
                                t = (gy * scale + sy) / (7 * scale)
                                top, bottom = ((255, 232, 120), (240, 150, 40)) if i < 4 else ((255, 132, 116), (206, 40, 62))
                                color = mix(top, bottom, t)
                                if gy * scale + sy < 2:
                                    color = (255, 250, 214, 255) if i < 4 else (255, 200, 188, 255)
                                px[x + gx * scale + sx, y0 + gy * scale + sy] = color
        x += 5 * scale + gap
    body = outline(outline(face, INK), INK)
    shadow = Image.new("RGBA", img.size, CLEAR)
    shadow.paste((20, 16, 34, 150), (0, 0), body.getchannel("A"))
    img.alpha_composite(shadow, (0, 3))
    img.alpha_composite(body)
    ball = lock_ball(22)
    img.alpha_composite(ball, (ball_x - 4, 9))
    img = img.crop(img.getbbox())
    img.save(OUT / "logo.png")

    icon = Image.new("RGBA", (32, 40), CLEAR)
    icon.alpha_composite(ball, (2, 2))
    icon = icon.crop(icon.getbbox())
    square = Image.new("RGBA", (40, 40), CLEAR)
    square.alpha_composite(icon, ((40 - icon.width) // 2, (40 - icon.height) // 2))
    square.resize((320, 320), Image.NEAREST).save(OUT / "icon.png")


def shaded_rect(d, box, base, light, dark):
    d.rectangle(box, fill=base)
    d.line([box[0], box[1], box[2], box[1]], fill=light)
    d.line([box[0], box[1], box[0], box[3]], fill=light)
    d.line([box[2], box[1], box[2], box[3]], fill=dark)
    d.line([box[0], box[3], box[2], box[3]], fill=dark)


def window_pane(d, x, y, w, h):
    d.rectangle([x, y, x + w, y + h], fill=INK)
    d.rectangle([x + 1, y + 1, x + w - 1, y + h - 1], fill=(120, 196, 240, 255))
    d.rectangle([x + 1, y + 1, x + w - 1, y + 2], fill=(190, 232, 255, 255))
    d.line([x + 2, y + h - 2, x + min(w, h) - 1, y + 2], fill=(222, 246, 255, 255))


def building(roof, roof_light, roof_dark, sign):
    w, h = 66, 62
    img = Image.new("RGBA", (w, h), CLEAR)
    d = ImageDraw.Draw(img)
    # walls
    shaded_rect(d, [5, 29, 60, 58], (236, 230, 220, 255), (255, 252, 244, 255), (190, 180, 176, 255))
    d.rectangle([5, 52, 60, 58], fill=(172, 160, 168, 255))
    d.line([5, 52, 60, 52], fill=(206, 196, 200, 255))
    # roof: three stepped bands with rounded corners
    for i, (inset, top, bottom) in enumerate([(7, 8, 14), (4, 14, 22), (1, 22, 31)]):
        d.rounded_rectangle([inset, top, w - 1 - inset, bottom], 2, fill=[roof_light, roof, roof][i])
        d.line([inset + 2, bottom, w - 3 - inset, bottom], fill=roof_dark)
        d.line([inset + 2, top, w - 3 - inset, top], fill=roof_light)
    # door
    d.rectangle([25, 37, 40, 58], fill=INK)
    d.rectangle([26, 38, 32, 57], fill=(146, 212, 244, 255))
    d.rectangle([34, 38, 39, 57], fill=(120, 190, 232, 255))
    d.line([27, 52, 31, 42], fill=(226, 248, 255, 255))
    d.rectangle([22, 57, 43, 59], fill=roof_dark)
    window_pane(d, 9, 37, 11, 10)
    window_pane(d, 45, 37, 11, 10)
    sign(img, d)
    return outline(img, INK, diagonal=False)


def sign_center(img, d):
    d.ellipse([23, 10, 42, 29], fill=INK)
    d.ellipse([24, 11, 41, 28], fill=WHITE)
    d.pieslice([24, 11, 41, 28], 180, 360, fill=(236, 74, 74, 255))
    d.rectangle([24, 19, 41, 20], fill=INK)
    d.ellipse([29, 16, 36, 23], fill=INK)
    d.ellipse([31, 18, 34, 21], fill=WHITE)


def sign_mart(img, d):
    d.rounded_rectangle([17, 12, 48, 26], 2, fill=INK)
    d.rounded_rectangle([18, 13, 47, 25], 2, fill=WHITE)
    rows = {
        "M": ["10001", "11011", "10101", "10001", "10001"],
        "A": ["01110", "10001", "11111", "10001", "10001"],
        "R": ["11110", "10001", "11110", "10010", "10001"],
        "T": ["11111", "00100", "00100", "00100", "00100"],
    }
    for i, letter in enumerate("MART"):
        for y, row in enumerate(rows[letter]):
            for x, bit in enumerate(row):
                if bit == "1":
                    d.point((21 + i * 6 + x, 17 + y), fill=(40, 96, 200, 255))


def mall():
    """A department store: three glass floors under a big sign."""
    w, h = 74, 74
    img = Image.new("RGBA", (w, h), CLEAR)
    d = ImageDraw.Draw(img)
    pink, light, dark = (226, 92, 150, 255), (252, 156, 196, 255), (150, 44, 96, 255)
    cream = (244, 234, 226, 255)
    shaded_rect(d, [5, 20, 68, 70], cream, WHITE, (196, 180, 182, 255))
    # floors of windows, with a pink ledge above each
    for y in (24, 38):
        for x in (9, 21, 33, 45, 57):
            window_pane(d, x, y, 8, 9)
        shaded_rect(d, [3, y + 11, 70, y + 13], pink, light, dark)
    # awnings and shop windows on the ground floor
    for x in (8, 50):
        window_pane(d, x, 56, 15, 11)
        for i in range(8):
            d.rectangle([x + i * 2, 52, x + i * 2 + 1, 56], fill=WHITE if i % 2 else pink)
    # doors
    d.rectangle([27, 53, 46, 70], fill=INK)
    d.rectangle([28, 54, 36, 69], fill=(146, 212, 244, 255))
    d.rectangle([38, 54, 45, 69], fill=(120, 190, 232, 255))
    d.line([29, 65, 34, 56], fill=(226, 248, 255, 255))
    d.rectangle([24, 69, 49, 71], fill=dark)
    # sign on the roof
    shaded_rect(d, [2, 17, 71, 21], pink, light, dark)
    d.rounded_rectangle([16, 3, 57, 18], 2, fill=INK)
    d.rounded_rectangle([17, 4, 56, 17], 2, fill=(255, 226, 110, 255))
    rows = {
        "M": ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
        "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
        "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    }
    for i, letter in enumerate("MALL"):
        for y, row in enumerate(rows[letter]):
            for x, bit in enumerate(row):
                if bit == "1":
                    d.point((22 + i * 8 + x, 7 + y), fill=dark)
    return outline(img, INK, diagonal=False)


def sign_pc(img, d):
    d.rounded_rectangle([20, 9, 45, 27], 2, fill=INK)
    d.rounded_rectangle([21, 10, 44, 26], 2, fill=(204, 210, 224, 255))
    d.rectangle([23, 12, 42, 23], fill=(24, 60, 74, 255))
    for i, length in enumerate([14, 9, 12]):
        d.line([25, 14 + i * 3, 25 + length, 14 + i * 3], fill=(110, 240, 190, 255))
    d.point((42, 25), fill=(240, 80, 80, 255))


def gate():
    img = Image.new("RGBA", (62, 66), CLEAR)
    d = ImageDraw.Draw(img)
    wood, light, dark = (168, 112, 66, 255), (214, 160, 100, 255), (112, 70, 44, 255)
    for x in (4, 48):
        shaded_rect(d, [x, 20, x + 9, 62], wood, light, dark)
        d.rectangle([x - 1, 58, x + 10, 63], fill=(150, 150, 162, 255))
        d.line([x - 1, 58, x + 10, 58], fill=(200, 200, 212, 255))
    d.polygon([(0, 21), (6, 8), (55, 8), (61, 21)], fill=(58, 150, 96, 255))
    d.line([6, 8, 55, 8], fill=(126, 214, 146, 255))
    d.line([0, 21, 61, 21], fill=(30, 96, 66, 255))
    for x in range(8, 58, 7):
        d.line([x, 10, x - 2 if x < 31 else x + 2, 20], fill=(42, 122, 80, 255))
    shaded_rect(d, [14, 23, 47, 36], light, (240, 200, 146, 255), dark)
    d.polygon([(38, 25), (44, 29), (38, 34)], fill=(200, 60, 54, 255))
    d.rectangle([19, 28, 38, 31], fill=(200, 60, 54, 255))
    tall_grass(img)
    return outline(img, INK, diagonal=False)


def tall_grass(img):
    """Tufts at the foot of the gate, so that the way to a route looks wild."""
    d = ImageDraw.Draw(img)
    for x in range(14, 48, 6):
        for dx, height, color in [(0, 9, (48, 136, 70, 255)), (2, 13, (84, 184, 88, 255)), (4, 8, (58, 152, 76, 255))]:
            d.line([x + dx, 64, x + dx + (1 if dx > 2 else -1 if dx < 2 else 0), 64 - height], fill=color, width=1)
            d.line([x + dx + 1, 64, x + dx + 1, 64 - height + 3], fill=color)


def grand_building(wall, roof, light, dark, crest):
    """A wide hall with columns and a pediment, for gyms and the like."""
    w, h = 76, 70
    img = Image.new("RGBA", (w, h), CLEAR)
    d = ImageDraw.Draw(img)
    shaded_rect(d, [6, 32, 69, 66], wall, mix(wall, WHITE, 0.5), mix(wall, INK, 0.3))
    # roof
    d.polygon([(38, 3), (2, 25), (73, 25)], fill=roof)
    d.line([38, 3, 2, 25], fill=light, width=2)
    d.line([38, 3, 73, 25], fill=dark, width=1)
    # beam, where the gym's type is shown
    shaded_rect(d, [1, 25, 74, 40], roof, light, dark)
    # columns
    for x in (8, 19, 51, 62):
        shaded_rect(d, [x, 41, x + 5, 64], mix(wall, WHITE, 0.45), WHITE, mix(wall, INK, 0.35))
    # door
    d.rectangle([28, 44, 47, 66], fill=INK)
    d.rectangle([29, 45, 37, 65], fill=mix(roof, INK, 0.35))
    d.rectangle([39, 45, 46, 65], fill=mix(roof, INK, 0.45))
    d.point([(36, 56), (40, 56)], fill=(250, 206, 84, 255))
    # steps
    d.rectangle([3, 65, 72, 67], fill=mix(wall, INK, 0.2))
    d.line([3, 65, 72, 65], fill=mix(wall, WHITE, 0.4))
    crest(d)
    return outline(img, INK, diagonal=False)


def crest_badge(d):
    d.polygon([(38, 9), (44, 15), (38, 22), (32, 15)], fill=INK)
    d.polygon([(38, 11), (42, 15), (38, 20), (34, 15)], fill=(250, 206, 84, 255))
    d.line([36, 15, 38, 13], fill=(255, 246, 200, 255))


def crest_skull(d):
    d.ellipse([33, 10, 43, 19], fill=(214, 206, 224, 255))
    d.rectangle([35, 18, 41, 21], fill=(214, 206, 224, 255))
    d.rectangle([35, 14, 36, 16], fill=INK)
    d.rectangle([40, 14, 41, 16], fill=INK)
    d.point([(37, 21), (39, 21)], fill=INK)
    for x in (12, 63):
        d.rectangle([x - 1, 28, x + 1, 36], fill=(196, 52, 84, 255))


def crest_crown(d):
    gold, shine = (250, 206, 84, 255), (255, 246, 200, 255)
    d.polygon([(31, 21), (30, 11), (34, 15), (38, 8), (42, 15), (46, 11), (45, 21)], fill=gold)
    d.line([31, 19, 45, 19], fill=(190, 136, 40, 255))
    d.point([(30, 11), (38, 8), (46, 11)], fill=shine)
    for x in (12, 24, 38, 52, 64):
        d.ellipse([x - 2, 30, x + 2, 34], fill=gold)


def bag():
    img = Image.new("RGBA", (30, 32), CLEAR)
    d = ImageDraw.Draw(img)
    base, light, dark = (206, 74, 70, 255), (244, 130, 112, 255), (142, 40, 56, 255)
    d.arc([9, 1, 20, 14], 180, 360, fill=dark, width=2)
    d.rounded_rectangle([4, 7, 25, 29], 6, fill=base)
    d.arc([5, 8, 18, 24], 170, 270, fill=light, width=2)
    d.rounded_rectangle([1, 16, 5, 27], 2, fill=dark)
    d.rounded_rectangle([24, 16, 28, 27], 2, fill=dark)
    d.rounded_rectangle([6, 18, 23, 28], 3, fill=light)
    d.line([7, 28, 22, 28], fill=dark)
    d.rectangle([4, 14, 25, 15], fill=dark)
    d.rectangle([13, 13, 16, 19], fill=(250, 206, 84, 255))
    d.rectangle([14, 20, 15, 21], fill=(180, 130, 40, 255))
    return outline(img, INK, diagonal=False)


def open_bag():
    """The bag seen from above, with its two pockets open. Keep in step with COLUMNS in field-kit-screen.ts."""
    img = Image.new("RGBA", (198, 118), CLEAR)
    d = ImageDraw.Draw(img)
    base, light, dark = (206, 74, 70, 255), (244, 130, 112, 255), (142, 40, 56, 255)
    d.rounded_rectangle([0, 0, 197, 117], 12, fill=INK)
    d.rounded_rectangle([1, 1, 196, 116], 11, fill=base)
    d.arc([2, 2, 24, 24], 180, 270, fill=light, width=2)
    d.line([12, 2, 185, 2], fill=light)
    d.line([12, 115, 185, 115], fill=dark)
    for x, tab, lining, seam in (
        (4, (232, 104, 152, 255), (252, 220, 232, 255), (240, 168, 196, 255)),
        (101, (72, 128, 208, 255), (216, 232, 250, 255), (156, 190, 234, 255)),
    ):
        d.rounded_rectangle([x, 4, x + 92, 113], 6, fill=dark)
        d.rounded_rectangle([x + 1, 5, x + 91, 112], 5, fill=tab)
        d.rounded_rectangle([x + 1, 15, x + 91, 112], 4, fill=lining)
        # Stitching around every place for an item
        for row in range(6):
            top = 16 + row * 16
            for dash in range(x + 4, x + 88, 4):
                d.line([dash, top + 15, dash + 1, top + 15], fill=seam)
    # Buckle
    d.rectangle([97, 40, 100, 78], fill=dark)
    d.rounded_rectangle([95, 52, 102, 65], 2, fill=INK)
    d.rounded_rectangle([96, 53, 101, 64], 1, fill=(250, 206, 84, 255))
    d.rectangle([98, 56, 99, 61], fill=(180, 130, 40, 255))
    img.save(OUT / "open-bag.png")


def memorial():
    img = Image.new("RGBA", (30, 32), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([6, 4, 23, 30], 8, fill=(150, 156, 176, 255))
    d.rectangle([6, 14, 23, 28], fill=(150, 156, 176, 255))
    d.arc([7, 5, 22, 22], 180, 280, fill=(210, 216, 230, 255), width=2)
    d.line([23, 12, 23, 28], fill=(104, 108, 134, 255))
    d.rectangle([3, 27, 26, 30], fill=(118, 124, 148, 255))
    d.line([3, 27, 26, 27], fill=(180, 186, 204, 255))
    d.ellipse([10, 9, 19, 18], fill=(92, 96, 122, 255))
    d.rectangle([10, 13, 19, 14], fill=(150, 156, 176, 255))
    d.ellipse([13, 12, 16, 15], fill=(210, 216, 230, 255))
    for x, color in [(5, (244, 120, 150, 255)), (9, (250, 214, 90, 255)), (22, (150, 170, 250, 255))]:
        d.line([x, 25, x, 29], fill=(60, 150, 80, 255))
        d.rectangle([x - 1, 23, x + 1, 25], fill=color)
        d.point((x, 24), fill=WHITE)
    return outline(img, INK, diagonal=False)


def town(name="town.png", seed=7, doors=(45, 121, 197, 279)):
    """The town square, or the open road if there are no doors for the path to lead to."""
    rng = random.Random(seed)
    img = Image.new("RGBA", (320, 180), CLEAR)
    d = ImageDraw.Draw(img)
    for y in range(0, 70):
        d.line([0, y, 320, y], fill=mix((92, 168, 236), (208, 238, 250), (y // 5 * 5) / 70))
    for cx, cy, s in [(44, 34, 1.0), (170, 27, 1.3), (276, 40, 0.8)]:
        for dx, dy, r in [(-12, 3, 6), (0, 0, 9), (12, 3, 7)]:
            d.ellipse([cx + (dx - r) * s, cy + (dy - r) * s, cx + (dx + r) * s, cy + (dy + r) * s], fill=(250, 253, 255, 255))
        d.rectangle([cx - 18 * s, cy + 5 * s, cx + 19 * s, cy + 10 * s], fill=(226, 242, 250, 255))
    d.ellipse([-60, 46, 130, 150], fill=(132, 196, 150, 255))
    d.ellipse([70, 54, 250, 160], fill=(116, 184, 140, 255))
    d.ellipse([190, 44, 390, 150], fill=(132, 196, 150, 255))
    # tree line
    for x in range(-6, 326, 11):
        y = 70 + rng.randint(-3, 3)
        d.ellipse([x - 8, y - 9, x + 8, y + 11], fill=(38, 112, 78, 255))
        d.ellipse([x - 6, y - 8, x + 3, y + 2], fill=(64, 150, 92, 255))
        d.ellipse([x - 4, y - 7, x, y - 3], fill=(104, 186, 108, 255))
    d.rectangle([0, 78, 320, 180], fill=(112, 196, 100, 255))
    for y in range(78, 180, 8):
        if (y // 8) % 2:
            d.rectangle([0, y, 320, y + 7], fill=(104, 188, 94, 255))
    # path
    d.rectangle([0, 114, 320, 134], fill=(226, 202, 146, 255))
    d.line([0, 113, 320, 113], fill=(174, 142, 92, 255))
    d.rectangle([0, 133, 320, 134], fill=(196, 166, 110, 255))
    for x in doors:
        d.rectangle([x - 9, 104, x + 9, 114], fill=(226, 202, 146, 255))
        d.line([x - 10, 104, x - 10, 113], fill=(174, 142, 92, 255))
        d.line([x + 10, 104, x + 10, 113], fill=(174, 142, 92, 255))
    for _ in range(70):
        x, y = rng.randint(0, 319), rng.randint(115, 131)
        d.line([x, y, x + rng.randint(1, 3), y], fill=rng.choice([(206, 178, 122, 255), (240, 222, 172, 255)]))
    for _ in range(80):
        x, y = rng.randint(2, 316), rng.choice([rng.randint(82, 111), rng.randint(137, 178)])
        color = (74, 158, 76, 255)
        d.point([(x, y), (x + 2, y), (x + 1, y + 1)], fill=color)
    for _ in range(26):
        x, y = rng.randint(4, 314), rng.choice([rng.randint(84, 110), rng.randint(138, 150)])
        color = rng.choice([(250, 110, 120, 255), (255, 224, 100, 255), (244, 244, 255, 255)])
        d.point([(x, y - 1), (x - 1, y), (x + 1, y), (x, y + 1)], fill=color)
        d.point((x, y), fill=(255, 250, 200, 255))
    img.save(OUT / name)


# Where each biome is: keep in step with MAP_SPOTS in route-screen.ts. The color is that of the land around it.
MAP_SPOTS = {
    "snowy_forest": (64, 48, (226, 238, 246)),
    "ice_cave": (97, 40, (196, 226, 244)),
    "mountain": (130, 50, (160, 150, 130)),
    "cave": (161, 42, (150, 122, 98)),
    "ruins": (194, 50, (198, 184, 134)),
    "graveyard": (225, 42, (126, 128, 120)),
    "abyss": (256, 51, (86, 74, 106)),
    "wasteland": (286, 43, (146, 98, 100)),
    "forest": (57, 78, (72, 144, 82)),
    "lake": (87, 71, (118, 192, 112)),
    "grass": (117, 81, (132, 206, 110)),
    "plains": (147, 73, (162, 216, 122)),
    "tall_grass": (177, 82, (98, 180, 88)),
    "construction_site": (207, 74, (204, 176, 122)),
    "factory": (236, 83, (164, 164, 168)),
    "power_plant": (265, 75, (188, 188, 150)),
    "volcano": (293, 78, (128, 82, 74)),
    "jungle": (59, 109, (50, 126, 70)),
    "swamp": (88, 102, (120, 134, 88)),
    "meadow": (117, 112, (160, 222, 132)),
    "fairy_cave": (147, 104, (220, 178, 212)),
    "beach": (176, 113, (244, 226, 164)),
    "sea": (207, 122, None),
    "badlands": (238, 111, (204, 130, 92)),
    "desert": (266, 105, (236, 206, 136)),
    "seabed": (296, 122, None),
}


def landmark(d, name, x, y):
    """A small picture standing on (x, y)."""

    def tree(tx, ty, color, snow=False):
        d.rectangle([tx - 1, ty - 2, tx, ty], fill=(112, 76, 48))
        d.polygon([(tx - 5, ty - 3), (tx, ty - 13), (tx + 4, ty - 3)], fill=INK)
        d.polygon([(tx - 4, ty - 4), (tx, ty - 11), (tx + 3, ty - 4)], fill=color)
        if snow:
            d.polygon([(tx - 2, ty - 8), (tx, ty - 11), (tx + 1, ty - 8)], fill=WHITE)

    def peak(px, py, w, h, color, cap=None):
        d.polygon([(px - w - 1, py), (px, py - h - 2), (px + w + 1, py)], fill=INK)
        d.polygon([(px - w + 1, py - 1), (px, py - h), (px + w - 1, py - 1)], fill=color)
        d.polygon([(px, py - h), (px + w - 1, py - 1), (px + 1, py - 1)], fill=mix(color, INK, 0.25))
        if cap:
            d.polygon([(px - w // 3, py - h * 2 // 3), (px, py - h), (px + w // 3, py - h * 2 // 3)], fill=cap)

    def cavern(color, hole):
        d.pieslice([x - 11, y - 11, x + 10, y + 11], 180, 360, fill=INK)
        d.pieslice([x - 10, y - 10, x + 9, y + 10], 180, 360, fill=color)
        d.pieslice([x - 4, y - 6, x + 4, y + 6], 180, 360, fill=hole)

    def tufts(color, height, spots):
        for tx, ty in spots:
            for dx in (-2, 0, 2):
                d.line([x + tx, y + ty, x + tx + dx, y + ty - height], fill=color)

    def box(x0, y0, x1, y1, color):
        d.rectangle([x + x0 - 1, y + y0 - 1, x + x1 + 1, y + y1 + 1], fill=INK)
        d.rectangle([x + x0, y + y0, x + x1, y + y1], fill=color)

    def waves(color):
        for wx, wy in ((-9, -6), (1, -8), (-3, -2), (6, -1)):
            d.arc([x + wx, y + wy, x + wx + 4, y + wy + 3], 180, 360, fill=color)
            d.arc([x + wx + 4, y + wy, x + wx + 8, y + wy + 3], 180, 360, fill=color)

    if name in ("forest", "jungle", "snowy_forest"):
        color = {"forest": (46, 124, 66), "jungle": (24, 100, 60), "snowy_forest": (86, 140, 130)}[name]
        for tx, ty in ((-7, -3), (6, -3), (0, 1)):
            tree(x + tx, y + ty, color, name == "snowy_forest")
    elif name == "mountain":
        peak(x - 6, y - 1, 7, 10, (140, 128, 112))
        peak(x + 3, y + 1, 9, 15, (156, 144, 124), WHITE)
    elif name == "volcano":
        peak(x, y + 1, 12, 15, (112, 66, 62), (250, 120, 50))
        d.line([x, y - 12, x - 3, y - 4], fill=(250, 120, 50))
        d.ellipse([x + 1, y - 20, x + 7, y - 15], fill=(120, 112, 118))
    elif name == "cave":
        cavern((166, 136, 108), INK)
    elif name == "ice_cave":
        cavern((168, 214, 240), (44, 84, 138))
        d.line([x - 6, y - 5, x - 3, y - 8], fill=WHITE)
    elif name == "fairy_cave":
        cavern((236, 156, 206), (120, 50, 120))
        for sx, sy in ((-9, -12), (8, -13), (0, -13)):
            d.line([x + sx - 1, y + sy, x + sx + 1, y + sy], fill=WHITE)
            d.line([x + sx, y + sy - 1, x + sx, y + sy + 1], fill=WHITE)
    elif name == "abyss":
        d.ellipse([x - 11, y - 9, x + 11, y + 1], fill=INK)
        d.ellipse([x - 8, y - 7, x + 8, y - 1], fill=(92, 52, 140))
        d.ellipse([x - 4, y - 5, x + 4, y - 2], fill=(16, 8, 28))
    elif name == "ruins":
        for px, top in ((-8, -10), (-1, -7), (6, -11)):
            box(px, top, px + 3, 0, (222, 212, 172))
        box(-9, 0, 10, 1, (190, 176, 130))
    elif name == "graveyard":
        for px, py in ((-7, -2), (5, -2), (-1, 1)):
            box(px - 2, py - 7, px + 2, py, (176, 182, 190))
            d.line([x + px, y + py - 6, x + px, y + py - 3], fill=INK)
            d.line([x + px - 1, y + py - 5, x + px + 1, y + py - 5], fill=INK)
    elif name == "wasteland":
        for px, h in ((-7, 9), (0, 14), (7, 8)):
            d.polygon([(x + px - 4, y + 1), (x + px + 1, y - h - 1), (x + px + 4, y + 1)], fill=INK)
            d.polygon([(x + px - 2, y), (x + px + 1, y - h + 2), (x + px + 2, y)], fill=(178, 90, 96))
    elif name == "lake":
        d.ellipse([x - 12, y - 9, x + 12, y + 2], fill=(56, 120, 170))
        d.ellipse([x - 11, y - 8, x + 11, y + 1], fill=(96, 178, 232))
        d.line([x - 5, y - 5, x + 1, y - 5], fill=(206, 238, 255))
        d.line([x, y - 2, x + 6, y - 2], fill=(206, 238, 255))
    elif name == "swamp":
        d.ellipse([x - 12, y - 7, x + 11, y + 2], fill=(74, 96, 78))
        d.ellipse([x - 9, y - 5, x + 8, y], fill=(104, 126, 100))
        for rx in (-7, 0, 6):
            d.line([x + rx, y - 1, x + rx, y - 9], fill=(52, 74, 44))
            d.rectangle([x + rx - 1, y - 11, x + rx, y - 8], fill=(124, 80, 48))
    elif name == "plains":
        tufts((104, 170, 78), 3, ((-8, -3), (1, -7), (8, -1), (-2, 0)))
    elif name == "grass":
        tufts((66, 146, 64), 5, ((-8, -4), (-1, -7), (7, -4), (-4, 1), (4, 1)))
    elif name == "tall_grass":
        tufts((36, 112, 52), 9, ((-8, -1), (-4, 0), (0, -1), (4, 0), (8, -1)))
    elif name == "meadow":
        for fx, fy, c in ((-8, -5, (250, 120, 160)), (0, -8, WHITE), (7, -4, (255, 220, 90)), (-3, 0, (255, 220, 90)), (4, 1, (250, 120, 160))):
            d.point([(x + fx - 1, y + fy), (x + fx + 1, y + fy), (x + fx, y + fy - 1), (x + fx, y + fy + 1)], fill=c)
            d.point((x + fx, y + fy), fill=(210, 140, 40))
    elif name == "construction_site":
        box(-3, -2, 8, 1, (188, 116, 66))
        d.line([x - 7, y + 1, x - 7, y - 15], fill=INK, width=3)
        d.line([x - 7, y, x - 7, y - 14], fill=(250, 190, 50))
        d.line([x - 10, y - 14, x + 9, y - 14], fill=INK, width=3)
        d.line([x - 9, y - 14, x + 8, y - 14], fill=(250, 190, 50))
        d.line([x + 6, y - 12, x + 6, y - 6], fill=INK)
    elif name == "factory":
        for cx in (-7, -1):
            box(cx, -13, cx + 2, -5, (200, 104, 84))
        box(-9, -6, 9, 1, (150, 158, 176))
        for wx in (-7, -2, 3):
            d.rectangle([x + wx, y - 4, x + wx + 2, y - 2], fill=(255, 226, 120))
    elif name == "power_plant":
        box(-9, -7, 9, 1, (116, 126, 150))
        d.polygon([(x + 2, y - 15), (x - 5, y - 5), (x, y - 5), (x - 2, y + 2), (x + 6, y - 8), (x + 1, y - 8)], fill=INK)
        d.polygon([(x + 1, y - 13), (x - 3, y - 6), (x + 1, y - 6), (x - 1, y), (x + 4, y - 7), (x, y - 7)], fill=(255, 224, 70))
    elif name == "beach":
        d.line([x - 4, y, x - 1, y - 11], fill=(132, 90, 56), width=2)
        for ex, ey in ((-9, -9), (-7, -14), (4, -14), (7, -9)):
            d.line([x - 1, y - 12, x + ex, y + ey], fill=(42, 130, 70), width=2)
        d.ellipse([x + 4, y - 3, x + 8, y + 1], fill=(240, 90, 90))
    elif name == "sea":
        waves((226, 246, 255))
    elif name == "badlands":
        for px, w, h in ((-6, 4, 8), (4, 5, 12)):
            box(px - w, -h, px + w, 1, (206, 122, 82))
            d.line([x + px - w, y - h + 3, x + px + w, y - h + 3], fill=(240, 176, 122))
            d.line([x + px - w, y - h + 6, x + px + w, y - h + 6], fill=(166, 86, 62))
    elif name == "desert":
        d.pieslice([x - 13, y - 5, x + 3, y + 7], 180, 360, fill=(214, 178, 104))
        d.line([x + 5, y + 1, x + 5, y - 11], fill=(54, 130, 74), width=3)
        d.line([x + 1, y - 7, x + 1, y - 4, x + 5, y - 4], fill=(54, 130, 74), width=2)
        d.line([x + 9, y - 9, x + 9, y - 6, x + 5, y - 6], fill=(54, 130, 74), width=2)
    elif name == "seabed":
        d.ellipse([x - 12, y - 9, x + 12, y + 3], fill=(26, 74, 142))
        for cx, c in ((-6, (250, 120, 140)), (1, (250, 176, 90)), (7, (220, 110, 200))):
            d.line([x + cx, y, x + cx, y - 6], fill=c)
            d.line([x + cx - 2, y - 5, x + cx, y - 2, x + cx + 2, y - 5], fill=c)


def region_map():
    """The whole region from above. Every pixel of land belongs to the nearest biome."""
    rng = random.Random(11)
    w, h = 320, 180
    waves = [(rng.uniform(0.03, 0.16), rng.uniform(0.03, 0.16), rng.uniform(0, 6.3)) for _ in range(7)]

    def noise(x, y, shift):
        return sum(math.sin(x * a + y * b + c + shift) for a, b, c in waves) / len(waves)

    ground = {}
    for y in range(h):
        for x in range(w):
            wx, wy = x + noise(x, y, 0) * 12, y + noise(x, y, 2) * 9
            name = min(MAP_SPOTS, key=lambda n: (MAP_SPOTS[n][0] - wx) ** 2 + ((MAP_SPOTS[n][1] - 4 - wy) * 1.15) ** 2)
            edge = min(x - 34, w - 10 - x, y - 24, 130 - y) + noise(x, y, 4) * 9
            ground[x, y] = name if edge > 0 and MAP_SPOTS[name][2] else None
    img = Image.new("RGBA", (w, h))
    px = img.load()
    for (x, y), name in ground.items():
        shore = min(
            (abs(dx) + abs(dy) for dx in range(-4, 5) for dy in range(-4, 5) if bool(ground.get((x + dx, y + dy))) != bool(name)),
            default=9,
        )
        if name:
            color = MAP_SPOTS[name][2]
            if shore <= 2:
                color = (246, 230, 176)
            elif ground.get((x + 1, y)) != name or ground.get((x, y + 1)) != name:
                color = mix(color, INK, 0.12)[:3]
            elif rng.random() < 0.06:
                color = mix(color, WHITE if rng.random() < 0.5 else INK, 0.12)[:3]
        else:
            color = (150, 214, 244) if shore <= 2 else (108, 184, 234) if shore <= 4 else (76, 152, 216)
            if shore > 4 and (x // 3 + y * 5) % 23 == 0 and y % 4 == 0:
                color = (98, 172, 228)
        px[x, y] = (*color, 255)
    d = ImageDraw.Draw(img)
    for name, (x, y, _) in sorted(MAP_SPOTS.items(), key=lambda spot: spot[1][1]):
        landmark(d, name, x, y)
    img.save(OUT / "map.png")


def pin():
    """A location pin, with its tip at the bottom center."""
    img = Image.new("RGBA", (17, 22), CLEAR)
    d = ImageDraw.Draw(img)
    red, light, dark = (232, 56, 60, 255), (255, 146, 136, 255), (164, 28, 48, 255)
    d.ellipse([1, 1, 15, 15], fill=red)
    d.polygon([(2, 11), (14, 11), (8, 20)], fill=red)
    d.line([(14, 11), (9, 19)], fill=dark)
    d.arc([1, 1, 15, 15], 290, 60, fill=dark)
    d.arc([2, 2, 14, 14], 180, 270, fill=light)
    d.ellipse([5, 5, 11, 11], fill=dark)
    d.ellipse([5, 5, 10, 10], fill=WHITE)
    outline(img, INK).save(OUT / "pin.png")


def journey_stops():
    """Icons for the stops along a run, as a strip of 11x11 frames, with the arrow last."""
    palette = {
        "g": (72, 184, 88, 255), "G": (36, 120, 64, 255), "r": (232, 72, 72, 255), "R": (168, 32, 52, 255),
        "w": WHITE, "b": (88, 152, 240, 255), "y": (248, 208, 72, 255), "o": (216, 136, 40, 255),
        "p": (150, 104, 216, 255), "P": (92, 56, 152, 255), "k": INK, "s": (248, 208, 168, 255), "c": (128, 232, 240, 255),
    }
    icons = [
        # Grass
        ["", "", "    g", " g  g  g", " gg g gg", "  ggggg", "  gGgGg", "   GGG"],
        # Trainer
        ["", "", "   rrr", "  rrrrr", "  kkwkk", "  wwwww", "   www"],
        # Town
        ["", "    r", "   rrr", "  rrrrr", " rrrrrrr", "  wwwww", "  wbwkw", "  wwwkw"],
        # Gym
        ["", "    y", "   yyy", "  yywyy", " yywwwyy", "  yywyo", "   yyo", "    o"],
        # Evil team
        ["", "  ppppp", " ppppppp", " pkkpkkp", " pkkpkkp", "  ppkpp", "  PpPpP", "  P P P"],
        # Legendary
        ["", "    c", "    c", "   ccc", " ccccccc", "  ccccc", "  cc cc", "  c   c"],
        # Elite Four
        ["", "  bbbbb", "  bbwbb", "  bwwwb", "  bbwbb", "  bbbbb", "   bbb", "    b"],
        # Champion
        ["", "", " y  y  y", " yy y yy", " yyyyyyy", " yryryry", " ooooooo"],
        # Double gym: two badges
        ["", " y     y", "yyy   yyy", "ywyy yywy", "yyyo oyyy", " yo   oy", "  y   y", "  o   o"],
        # Trainers in a pair
        ["", "", " rr   bb", "rrrr bbbb", "kwwk kwwk", "wwww wwww", " ww   ww"],
        # Somebody to meet, who could be anyone
        ["", "   www", "  wwwww", "  ww ww", "     ww", "    ww", "", "    ww"],
        # A parent, with long hair
        ["", "   ooo", "  ooooo", "  oskso", "  ossso", "  ossso", "  rrrrr", "  rrrrr"],
        # An inventor, with goggles
        ["", "   yyy", "  yyyyy", "  bbkbb", "  sssss", "   sss", "  wwwww", "  wwwww"],
        # A traveler, with a green cap
        ["", "   ggg", "  ggggg", " GGGGG", "  sksks", "   sss", "  bbbbb", "  bbbbb"],
        # Arrow
        ["", "", "", "  yyyyy", "   yyy", "    y"],
    ]
    strip = Image.new("RGBA", (11 * len(icons), 11), CLEAR)
    for index, rows in enumerate(icons):
        icon = Image.new("RGBA", (11, 11), CLEAR)
        for y, row in enumerate(rows):
            for x, char in enumerate(row):
                if char != " ":
                    icon.putpixel((x + 1, y + 1), palette[char])
        strip.paste(outline(icon, INK, diagonal=False), (index * 11, 0))
    strip.save(OUT / "stops.png")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    logo()
    building((226, 76, 74, 255), (252, 136, 122, 255), (160, 40, 56, 255), sign_center).save(OUT / "pokemon-center.png")
    building((66, 128, 226, 255), (134, 186, 250, 255), (36, 74, 160, 255), sign_mart).save(OUT / "mart.png")
    mall().save(OUT / "mall.png")
    building((138, 98, 206, 255), (188, 152, 240, 255), (88, 56, 148, 255), sign_pc).save(OUT / "pc.png")
    gate().save(OUT / "gate.png")
    grand_building(
        (226, 214, 190, 255), (206, 132, 52, 255), (250, 190, 104, 255), (140, 78, 34, 255), crest_badge
    ).save(OUT / "gym.png")
    grand_building(
        (104, 98, 122, 255), (66, 56, 88, 255), (118, 100, 150, 255), (36, 28, 52, 255), crest_skull
    ).save(OUT / "hideout.png")
    grand_building(
        (232, 234, 244, 255), (74, 82, 176, 255), (142, 152, 236, 255), (42, 44, 110, 255), crest_crown
    ).save(OUT / "league.png")
    bag().save(OUT / "bag.png")
    memorial().save(OUT / "memorial.png")
    town()
    town("road.png", 11, ())
    open_bag()
    region_map()
    pin()
    journey_stops()


if __name__ == "__main__":
    main()
