#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Pokelocke contributors
#
# SPDX-License-Identifier: AGPL-3.0-only
"""Draws the skin that replaces the engine's windows, HP boxes and battle buttons.

It takes after the handheld games: white windows with dark text, and HP boxes that come out of the edge of the screen.

Every piece keeps the frame layout of the texture it stands in for, and all but the HP boxes also its size.
The pieces are stacked in one image, and `ui-skin.json` lists where each of them is.
Run from the repository root; needs Pillow and the `assets` submodule.
"""

import json
import random
from pathlib import Path

from PIL import Image, ImageDraw

ENGINE = Path("assets/images/ui")
OUT = Path("src/pokelocke/assets")
INK = (40, 48, 72, 255)
PAPER = (248, 248, 248, 255)
PAPER_SHADE = (216, 220, 232, 255)
TEAL = (40, 88, 112, 255)
TEAL_DARK = (32, 68, 92, 255)
TEAL_LIGHT = (72, 128, 152, 255)
WHITE = (248, 248, 248, 255)
CLEAR = (0, 0, 0, 0)
NIGHT = (16, 24, 33, 255)
NIGHT_LINE = (24, 34, 46, 255)
NIGHT_DOT = (44, 56, 72, 255)
SLATE = (56, 64, 80, 255)
# The plates of the HP boxes, from top to bottom.
PLATE = [(236, 238, 242, 255), (224, 227, 233, 255), (212, 216, 223, 255), (196, 201, 210, 255)]
# How much further the end of a plate reaches at the bottom.
SLANT = 7
# The tabs for types at the end of a plate. Keep both in step with `battle-info.ts`.
TYPE_TAB = (17, 21)
# How high a type symbol can be on half a tab.
HALF_SYMBOL = 8
# Border colours, by the window type that players can pick in the settings.
ACCENTS = [(104, 144, 208, 255), (208, 88, 64, 255), (88, 176, 112, 255), (224, 168, 64, 255), (136, 136, 152, 255)]
# The frame of name boxes, in the same order.
BAR_ACCENTS = [(216, 176, 80, 255), (208, 88, 64, 255), (104, 192, 128, 255), (240, 240, 240, 255), (136, 144, 168, 255)]

def shade(color, factor):
    return tuple(min(255, round(channel * factor)) for channel in color[:3]) + (255,)


def card(size, box, fill, border, radius=4, ink=INK, light=None):
    """A rounded panel: dark outline, coloured border, flat fill with a lit top edge."""
    img = Image.new("RGBA", size, CLEAR)
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, radius, fill=ink)
    d.rounded_rectangle([x0 + 1, y0 + 1, x1 - 1, y1 - 1], max(radius - 1, 0), fill=border)
    d.rounded_rectangle([x0 + 2, y0 + 2, x1 - 2, y1 - 2], max(radius - 2, 0), fill=fill)
    if light:
        d.line([x0 + 4, y0 + 2, x1 - 4, y0 + 2], fill=light)
    return img


def window(accent, thickness):
    img = Image.new("RGBA", (24, 24), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 23, 23], 5, fill=INK)
    d.rounded_rectangle([1, 1, 22, 22], 4, fill=accent)
    inner = 1 + thickness
    d.line([4, 1, 19, 1], fill=shade(accent, 1.35))
    d.line([1, 4, 1, 19], fill=shade(accent, 1.35))
    d.rounded_rectangle([inner, inner, 23 - inner, 23 - inner], 3, fill=shade(accent, 0.62))
    d.rounded_rectangle([inner + 1, inner + 1, 22 - inner, 22 - inner], 2, fill=PAPER_SHADE)
    d.rounded_rectangle([inner + 2, inner + 2, 22 - inner, 22 - inner], 2, fill=PAPER)
    return img


def message_bar(size, accent):
    """White, in a rounded frame, like the text box of the handheld games."""
    img = Image.new("RGBA", size, SLATE)
    d = ImageDraw.Draw(img)
    right, bottom = size[0] - 1, size[1] - 1
    d.rounded_rectangle([1, 1, right - 1, bottom - 1], 5, fill=accent)
    d.line([6, 1, right - 6, 1], fill=shade(accent, 1.3))
    d.rounded_rectangle([3, 3, right - 3, bottom - 3], 4, fill=shade(accent, 0.62))
    d.rounded_rectangle([4, 4, right - 4, bottom - 4], 3, fill=PAPER_SHADE)
    d.rounded_rectangle([5, 5, right - 4, bottom - 4], 3, fill=PAPER)
    return img


def stack(images):
    sheet = Image.new("RGBA", (max(i.width for i in images), sum(i.height for i in images)), CLEAR)
    y = 0
    for image in images:
        sheet.paste(image, (0, y))
        y += image.height
    return sheet


def row(images):
    sheet = Image.new("RGBA", (sum(i.width for i in images), images[0].height), CLEAR)
    x = 0
    for image in images:
        sheet.paste(image, (x, 0))
        x += image.width
    return sheet


def hp_track(img, box):
    """Where an HP bar goes: a dark case with HP on it in orange, and a white line around the bar itself."""
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    d.rounded_rectangle([x0 - 16, y0 - 2, x1 + 2, y1 + 2], 2, fill=INK)
    d.rectangle([x0 - 1, y0 - 1, x1 + 1, y1 + 1], fill=WHITE)
    d.rectangle(box, fill=(72, 72, 88, 255))
    letters = ["##.##.####.", "##.##.##.##", "#####.####.", "##.##.##...", "##.##.##..."]
    top = (y0 + y1) // 2 - 2
    for y, line in enumerate(letters):
        for x, value in enumerate(line):
            if value == "#":
                img.putpixel((x0 - 14 + x, top + y), (248, 168, 48, 255))


def slant_at(row, last_row):
    """How far the end of a plate stays back on a row."""
    return round((last_row - row) * SLANT / last_row)


def hp_box(size, body, side, hp=None, exp=None):
    """A metal plate that comes out of the edge of the screen, with a slanted end towards its Pokemon.

    `body` is the part in view. The plate runs on to the edge of the image on the side that it comes from.
    """
    img = Image.new("RGBA", size, CLEAR)
    x0, y0, x1, y1 = body
    foot = y1 - 5 if exp else y1

    def plate(inset, top, bottom):
        """Which pixels are on the plate. The slanted end reaches further out at the bottom."""
        for y in range(top + inset, bottom + 1 - inset):
            slant = slant_at(y - y0, foot - y0) + inset
            cells = range(0, x1 - slant + 1) if side == "left" else range(x0 + slant, size[0])
            for x in cells:
                yield x, y

    for x, y in plate(0, y0, foot):
        img.putpixel((x, y), INK)
    height = foot - y0
    for x, y in plate(1, y0, foot):
        depth = (y - y0) / height
        img.putpixel((x, y), WHITE if y == y0 + 1 else PLATE[min(int(depth * len(PLATE)), len(PLATE) - 1)])
    if exp:
        # A dark strip under the plate for the experience bar
        for y in range(foot + 1, y1 + 1):
            for x in range(x0 + 2 + y - foot, size[0]):
                img.putpixel((x, y), SLATE)
        ImageDraw.Draw(img).rectangle(exp, fill=(104, 112, 128, 255))
    if hp:
        hp_track(img, hp)
    return img


def flatten(symbol, height):
    """Takes rows out of a type symbol until it fits, each time the one that is most like the row above it."""
    rows = [{x for x, y in symbol if y == row} for row in range(min(y for _, y in symbol), max(y for _, y in symbol) + 1)]
    while len(rows) > height:
        del rows[min(range(2, len(rows) - 1), key=lambda row: len(rows[row] ^ rows[row - 1]))]
    return [(x, y) for y, row in enumerate(rows) for x in row]


def type_tabs():
    """The engine's type symbols on slanted tabs that carry on from the end of a plate, for each side.

    A type can have a whole tab, or the top or bottom half of one. The halves share the line between them.
    """
    source = Image.open(ENGINE / "pbinfo_enemy_type1.png").convert("RGBA")
    data = json.loads((ENGINE / "pbinfo_enemy_type1.json").read_text())
    width, height = TYPE_TAB
    parts = {"": (0, height - 1), "top_": (0, height // 2), "bottom_": (height // 2, height - 1)}
    tabs = {}
    for entry in data["textures"][0]["frames"]:
        area = entry["frame"]
        frame = source.crop((area["x"], area["y"], area["x"] + area["w"], area["y"] + area["h"]))
        colors = {}
        for count, color in frame.getcolors(area["w"] * area["h"]):
            if color[3] == 255 and max(color[:3]) > 60 and min(color[:3]) < 235:
                colors[color] = colors.get(color, 0) + count
        base = max(colors, key=colors.get)
        whole_symbol = [
            (x, y) for y in range(1, area["h"] - 1) for x in range(3, 17)
            if frame.getpixel((x, y))[3] == 255 and min(frame.getpixel((x, y))[:3]) >= 235
        ]
        for side in ("enemy", "player"):
            for part, (first, last) in parts.items():
                tab = Image.new("RGBA", (width + SLANT + 1, last - first + 1), CLEAR)
                lefts = []
                for y in range(first, last + 1):
                    slant = slant_at(y, height - 1)
                    left = SLANT - slant if side == "enemy" else slant
                    lefts.append(left)
                    for x in range(left, left + width + 1):
                        is_edge = y in (first, last) or x in (left, left + width)
                        color = INK if is_edge else shade(base, 1.25) if y == 1 else shade(base, 0.8) if y == height - 2 else base
                        tab.putpixel((x, y - first), color)
                symbol = flatten(whole_symbol, HALF_SYMBOL) if part else whole_symbol
                columns, rows = [x for x, _ in symbol], [y for _, y in symbol]
                dx = round((lefts[0] + lefts[-1] + width) / 2 - (min(columns) + max(columns)) / 2)
                dy = round((last - first) / 2 - (min(rows) + max(rows)) / 2)
                for x, y in symbol:
                    tab.putpixel((x + dx, y + dy), WHITE)
                tabs[f"pokelocke_type_{side}_{part}{entry['filename']}"] = tab
    return tabs


def party_background():
    """A dark sheet with a faint grid, as in the fifth generation."""
    img = Image.new("RGBA", (320, 180), NIGHT)
    d = ImageDraw.Draw(img)
    for x in range(5, 320, 12):
        d.line([x, 0, x, 179], fill=NIGHT_LINE)
    for y in range(3, 180, 12):
        d.line([0, y, 319, y], fill=NIGHT_LINE)
        for x in range(5, 320, 12):
            d.point((x, y), fill=NIGHT_DOT)
    return img


# Colours of the party cards: outline, rim, body, body light and the band at the foot.
CARDS = {
    "": ((99, 90, 132, 255), (232, 232, 240, 255), (50, 55, 86, 255), (72, 78, 114, 255), (26, 24, 50, 255)),
    "_sel": ((24, 120, 136, 255), (72, 232, 232, 255), (39, 92, 132, 255), (72, 150, 184, 255), (10, 47, 85, 255)),
    "_fnt": ((84, 48, 60, 255), (184, 144, 152, 255), (74, 38, 52, 255), (98, 54, 68, 255), (40, 20, 32, 255)),
    "_fnt_sel": ((136, 40, 56, 255), (248, 136, 136, 255), (124, 48, 64, 255), (164, 76, 88, 255), (72, 20, 36, 255)),
    "_swap": ((128, 88, 24, 255), (240, 200, 88, 255), (98, 78, 40, 255), (132, 108, 58, 255), (56, 42, 20, 255)),
    "_swap_sel": ((160, 104, 16, 255), (255, 232, 120, 255), (150, 112, 40, 255), (190, 150, 66, 255), (88, 62, 20, 255)),
}


def slanted(size, cut, inset=0):
    """The outline of a plate whose top left and bottom right corners are cut off."""
    width, height = size
    right, bottom = width - 1 - inset, height - 1 - inset
    dx, dy = cut
    return [(dx + inset / 2, inset), (right, inset), (right, bottom - dy + inset / 2), (right - dx + inset / 2, bottom),
            (inset, bottom), (inset, dy + inset / 2)]


def party_card(colors):
    """Keep in step with the slices in `party-card.ts`."""
    outline, rim, body, light, band = colors
    size = (24, 30)
    img = Image.new("RGBA", size, CLEAR)
    d = ImageDraw.Draw(img)
    for inset, color in ((0, outline), (1, rim), (2, body)):
        d.polygon(slanted(size, (4, 7), inset), fill=color)
    face = Image.new("L", size, 0)
    ImageDraw.Draw(face).polygon(slanted(size, (4, 7), 2), fill=255)
    paint = Image.new("RGBA", size, body)
    pd = ImageDraw.Draw(paint)
    pd.rectangle([0, 0, 23, 3], fill=light)
    pd.rectangle([0, 17, 23, 29], fill=band)
    img.paste(paint, (0, 0), face)
    return img


def dark_button(is_selected):
    outline, rim, body, light, foot = CARDS["_sel" if is_selected else ""]
    size = (20, 15)
    img = Image.new("RGBA", size, CLEAR)
    d = ImageDraw.Draw(img)
    d.polygon(slanted(size, (3, 4)), fill=(8, 10, 18, 255))
    d.polygon(slanted(size, (3, 4), 1), fill=rim if is_selected else (150, 152, 176, 255))
    d.polygon(slanted(size, (3, 4), 2), fill=body)
    d.line([5, 2, 17, 2], fill=light)
    d.rectangle([2, 9, 14, 12], fill=foot if is_selected else (34, 36, 62, 255))
    return img


def pixels(rows, color, shadow=None):
    img = Image.new("RGBA", (len(rows[0]) + 1, len(rows) + 1), CLEAR)
    for offset, paint in ((1, shadow), (0, color)):
        for y, row in enumerate(rows):
            for x, value in enumerate(row):
                if paint and value == "#":
                    img.putpixel((x + offset, y + offset), paint)
    return img


def box_wallpaper():
    """Grass, with darker blades and lighter tips here and there. Keep the size in step with BOX in `box-screen.ts`."""
    img = Image.new("RGBA", (192, 118), (140, 206, 132, 255))
    rng = random.Random(5)
    for row in range(0, 118, 5):
        for column in range(0, 192, 7):
            x, y = column + rng.randrange(6), row + rng.randrange(4)
            for dx, dy, color in (
                (0, 0, (156, 239, 148, 255)), (0, 1, (156, 222, 148, 255)), (0, 2, (132, 189, 123, 255)),
                (2, 1, (156, 222, 148, 255)), (1, 2, (132, 189, 123, 255)), (2, 2, (123, 176, 115, 255)),
            ):
                if rng.random() < 0.85 and x + dx < 192 and y + dy < 118:
                    img.putpixel((x + dx, y + dy), color)
    return img


def button():
    """A button to be tinted: light on top, darker at the foot."""
    img = Image.new("RGBA", (16, 16), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 15, 15], 4, fill=(48, 48, 56, 255))
    d.rounded_rectangle([1, 1, 14, 14], 3, fill=(176, 176, 176, 255))
    d.rounded_rectangle([1, 1, 14, 12], 3, fill=(255, 255, 255, 255))
    return img


def button_rim():
    """The white edge of a button, which keeps its colour whatever the face is tinted."""
    img = Image.new("RGBA", (16, 16), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 15, 15], 4, fill=(24, 28, 40, 255))
    d.rounded_rectangle([1, 1, 14, 14], 3, fill=WHITE)
    d.rounded_rectangle([2, 2, 13, 13], 2, fill=CLEAR)
    return img


def control_panel():
    """What the buttons of the battle menus lie on."""
    img = Image.new("RGBA", (320, 48), (64, 70, 86, 255))
    d = ImageDraw.Draw(img)
    for y in range(2, 48, 4):
        d.line([0, y, 319, y], fill=(58, 64, 79, 255))
    d.line([0, 0, 319, 0], fill=INK)
    d.line([0, 1, 319, 1], fill=(112, 120, 140, 255))
    return img


def corners():
    """The four red brackets around whatever the cursor is on."""
    img = Image.new("RGBA", (18, 18), CLEAR)
    d = ImageDraw.Draw(img)
    for color, inset in ((WHITE, 0), ((232, 48, 40, 255), 1)):
        for x, y, dx, dy in ((0, 0, 1, 1), (17, 0, -1, 1), (0, 17, 1, -1), (17, 17, -1, -1)):
            x, y = x + dx * inset, y + dy * inset
            reach, weight = 6 - 2 * inset, 3 - 2 * inset
            for step in range(weight + 1):
                d.line([x, y + dy * step, x + dx * reach, y + dy * step], fill=color)
                d.line([x + dx * step, y, x + dx * step, y + dy * reach], fill=color)
    return img


def move_frame():
    """The rim of a move button, to be tinted in the colour of its type."""
    img = Image.new("RGBA", (18, 18), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 17, 17], 4, fill=(56, 56, 64, 255))
    d.rounded_rectangle([1, 1, 16, 16], 3, fill=(200, 200, 200, 255))
    d.rounded_rectangle([1, 1, 16, 14], 3, fill=WHITE)
    return img


def move_face():
    img = Image.new("RGBA", (18, 18), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([3, 3, 14, 14], 2, fill=(208, 204, 184, 255))
    d.rounded_rectangle([4, 4, 14, 14], 2, fill=(248, 244, 224, 255))
    return img


def level_tab():
    """The little tab that slides in when somebody levels up. The icon goes into its round end."""
    img = Image.new("RGBA", (34, 14), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 40, 13], 5, fill=SLATE)
    d.rounded_rectangle([1, 1, 40, 12], 4, fill=PLATE[-1])
    d.rounded_rectangle([1, 1, 40, 10], 4, fill=PLATE[0])
    return img


def main():
    pieces = {}
    for index, accent in enumerate(ACCENTS, 1):
        for suffix, thickness in (("", 2), ("_thin", 1), ("_xthin", 1)):
            pieces[f"window_{index}{suffix}"] = window(accent, thickness)
    pieces["bg"] = stack([message_bar((320, 48), accent) for accent in ACCENTS])
    pieces["overlay_message"] = message_bar((512, 96), ACCENTS[0])
    pieces["namebox"] = row([card((20, 20), [0, 0, 19, 19], TEAL, accent, 5) for accent in BAR_ACCENTS])

    # The engine's boxes, and 10 more pixels to reach the edge of the screen.
    for suffix in ("", "_stats"):
        hp = None if suffix else [77, 30, 124, 32]
        exp = None if suffix else [40, 39, 124, 40]
        pieces[f"pbinfo_player{suffix}"] = hp_box((140, 42), [11, 16, 139, 41 if exp else 36], "right", hp, exp)
        pieces[f"pbinfo_player_mini{suffix}"] = hp_box((140, 42), [11, 16, 139, 36], "right", hp)
        hp = None if suffix else [59, 14, 106, 16]
        pieces[f"pbinfo_enemy_mini{suffix}"] = hp_box((140, 31), [0, 0, 118, 20], "left", hp)
        hp = None if suffix else [69, 13, 154, 16]
        pieces[f"pbinfo_enemy_boss{suffix}"] = hp_box((188, 31), [0, 0, 166, 20], "left", hp)
    pieces.update(type_tabs())

    for name in ("party_bg", "party_bg_double", "party_bg_double_manage"):
        pieces[name] = party_background()
    pieces["party_exp_bar"] = level_tab()
    pieces["pokelocke_button"] = button()
    pieces["pokelocke_button_rim"] = button_rim()
    pieces["pokelocke_panel"] = control_panel()
    pieces["pokelocke_corners"] = corners()
    pieces["pokelocke_move_frame"] = move_frame()
    pieces["pokelocke_move_face"] = move_face()

    for state, colors in CARDS.items():
        pieces[f"pokelocke_card{state}"] = party_card(colors)
    pieces["pokelocke_dark_button"] = dark_button(False)
    pieces["pokelocke_dark_button_sel"] = dark_button(True)
    pieces["pokelocke_box_wallpaper"] = box_wallpaper()
    cross = ["##...##", "###.###", ".#####.", "..###..", ".#####.", "###.###", "##...##"]
    pieces["pokelocke_cross"] = pixels(cross, (240, 64, 56, 255), (72, 8, 16, 255))
    chevrons = ["...#...#", "..##..##", ".##..##.", "##..##..", ".##..##.", "..##..##", "...#...#"]
    pieces["pokelocke_chevrons"] = pixels(chevrons, WHITE, (24, 24, 24, 255))
    pieces["pokelocke_arrow"] = pixels(["#...", "##..", "###.", "####", "###.", "##..", "#..."], WHITE)

    # Next to each other in columns, which keeps the image within what every graphics card can load.
    limit, x, y, width = 1024, 0, 0, 0
    places = {}
    for name, piece in sorted(pieces.items(), key=lambda entry: (-entry[1].width, entry[0])):
        engine_file = ENGINE / ("windows" if name.startswith("window_") else "") / f"{name}.png"
        if engine_file.exists() and not name.startswith(("pbinfo_player", "pbinfo_enemy")):
            assert Image.open(engine_file).size == piece.size, f"{name}: {piece.size}"
        if y + piece.height > limit:
            x, y, width = x + width + 2, 0, 0
        places[name] = [x, y, piece.width, piece.height]
        y += piece.height + 2
        width = max(width, piece.width)
    sheet = Image.new("RGBA", (x + width, limit), CLEAR)
    for name, (left, top, _, _) in places.items():
        sheet.paste(pieces[name], (left, top))
    sheet.save(OUT / "ui-skin.png", optimize=True)
    lines = ",\n".join(f'  "{name}": {json.dumps(place)}' for name, place in sorted(places.items()))
    (OUT / "ui-skin.json").write_text(f"{{\n{lines}\n}}\n")


if __name__ == "__main__":
    main()
