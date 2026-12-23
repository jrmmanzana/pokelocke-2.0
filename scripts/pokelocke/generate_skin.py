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
from pathlib import Path

from PIL import Image, ImageDraw

ENGINE = Path("assets/images/ui")
OUT = Path("src/pokelocke/assets")
INK = (40, 48, 72, 255)
PAPER = (248, 248, 248, 255)
PAPER_SHADE = (216, 220, 232, 255)
MOSS_SHADE = (88, 112, 104, 255)
TEAL = (40, 88, 112, 255)
TEAL_DARK = (32, 68, 92, 255)
TEAL_LIGHT = (72, 128, 152, 255)
WHITE = (248, 248, 248, 255)
CLEAR = (0, 0, 0, 0)
SLATE = (56, 64, 80, 255)
PLATE = (244, 244, 236, 255)
PLATE_SHADE = (200, 204, 196, 255)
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


def groove(img, box):
    """The track of an HP bar: a white ring in the grey-green that the HP label sits on."""
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, 2, fill=MOSS_SHADE)
    d.rounded_rectangle([x0 + 1, y0 + 1, x1 - 1, y1 - 1], 1, fill=WHITE)
    d.rectangle([x0 + 1, y0 + 2, x1 - 2, y1 - 2], fill=(72, 72, 96, 255))


def hp_box(size, body, side, hp=None, exp=None):
    """A light plate that comes out of the edge of the screen and points at its Pokemon.

    `body` is the part in view. The plate runs on to the edge of the image on the side that it comes from.
    """
    img = Image.new("RGBA", size, CLEAR)
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = body
    left, right = (-8, x1) if side == "left" else (x0, size[0] + 8)
    middle = y0 + 12

    def plate(inset, fill, bottom=y1):
        d.rounded_rectangle([left + inset, y0 + inset, right - inset, bottom - inset], max(4 - inset, 1), fill=fill)

    def arrow(inset, fill):
        tip, base = (x1 + 6 - inset, x1 - 1) if side == "left" else (x0 - 6 + inset, x0 + 1)
        d.polygon([(base, middle - 6 + inset), (tip, middle), (base, middle + 6 - inset)], fill=fill)

    arrow(0, SLATE)
    plate(0, SLATE)
    arrow(1.5, PLATE)
    plate(1, PLATE_SHADE)
    plate(1, PLATE, y1 - 3)
    d.line([max(left + 4, 0), y0 + 1, min(right - 4, size[0]), y0 + 1], fill=WHITE)
    if exp:
        # A dark foot for the experience bar
        d.rounded_rectangle([left, exp[1] - 3, right, y1], 3, fill=SLATE)
        d.rectangle(exp, fill=(104, 112, 128, 255))
    if hp:
        groove(img, hp)
    return img


def type_badges(name):
    """The engine's slanted type icons as rounded badges."""
    source = Image.open(ENGINE / f"{name}.png").convert("RGBA")
    data = json.loads((ENGINE / f"{name}.json").read_text())
    height = data["textures"][0]["frames"][0]["frame"]["h"] if "textures" in data else next(
        iter(data["frames"].values() if isinstance(data["frames"], dict) else data["frames"])
    )["frame"]["h"]
    sheet = Image.new("RGBA", source.size, CLEAR)
    for top in range(0, source.height, height):
        frame = source.crop((0, top, source.width, top + height))
        colors = {}
        for count, color in frame.getcolors(source.width * height):
            if color[3] == 255 and max(color[:3]) > 60 and min(color[:3]) < 235:
                colors[color] = colors.get(color, 0) + count
        base = max(colors, key=colors.get)
        badge = Image.new("RGBA", frame.size, CLEAR)
        d = ImageDraw.Draw(badge)
        d.rounded_rectangle([1, 0, 18, height - 1], 3, fill=INK)
        d.rounded_rectangle([2, 1, 17, height - 2], 2, fill=base)
        for y in range(1, height - 1):
            for x in range(3, 17):
                pixel = frame.getpixel((x, y))
                if pixel[3] == 255 and min(pixel[:3]) >= 235:
                    badge.putpixel((x, y), WHITE)
        sheet.paste(badge, (0, top))
    return sheet


def party_background():
    """Teal pinstripes in a darker frame, as in the third generation."""
    img = Image.new("RGBA", (320, 180), (32, 104, 96, 255))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([14, 5, 340, 200], 8, fill=(72, 168, 160, 255))
    for y in range(6, 180, 2):
        inset = max(0, 6 - (y - 5)) if y < 11 else 0
        d.line([14 + inset, y, 320, y], fill=(56, 144, 136, 255))
    d.rectangle([0, 146, 320, 180], fill=(32, 104, 96, 255))
    return img


def ability_bar(side):
    """The banner that an ability slides in on. It is flush with the edge of the screen that it comes from."""
    source = Image.open(ENGINE / f"ability_bar_{side}.png").convert("RGBA")
    x0, y0, x1, y1 = source.getbbox()
    box = [x0 - 6, y0, x1 - 1, y1 - 1] if side == "left" else [x0, y0, x1 + 5, y1 - 1]
    return card(source.size, box, TEAL, BAR_ACCENTS[0], 5, light=None)


def button():
    """A button to be tinted: light on top, darker at the foot."""
    img = Image.new("RGBA", (16, 16), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 15, 15], 4, fill=(48, 48, 56, 255))
    d.rounded_rectangle([1, 1, 14, 14], 3, fill=(176, 176, 176, 255))
    d.rounded_rectangle([1, 1, 14, 12], 3, fill=(255, 255, 255, 255))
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
    d.rounded_rectangle([1, 1, 40, 12], 4, fill=PLATE_SHADE)
    d.rounded_rectangle([1, 1, 40, 10], 4, fill=PLATE)
    return img


def main():
    pieces = {}
    for index, accent in enumerate(ACCENTS, 1):
        for suffix, thickness in (("", 2), ("_thin", 1), ("_xthin", 1)):
            pieces[f"window_{index}{suffix}"] = window(accent, thickness)
    pieces["bg"] = stack([message_bar((320, 48), accent) for accent in ACCENTS])
    pieces["overlay_message"] = message_bar((512, 96), ACCENTS[0])
    pieces["namebox"] = row([card((20, 20), [0, 0, 19, 19], TEAL, accent, 5) for accent in BAR_ACCENTS])
    for side in ("left", "right"):
        pieces[f"ability_bar_{side}"] = ability_bar(side)

    # The engine's boxes, and 10 more pixels to reach the edge of the screen.
    for suffix in ("", "_stats"):
        hp = None if suffix else [67, 18, 118, 23]
        pieces[f"pbinfo_player{suffix}"] = hp_box((140, 42), [6, 1, 139, 41], "right", hp, None if suffix else [32, 39, 116, 40])
        height = Image.open(ENGINE / f"pbinfo_player_mini{suffix}.png").height
        pieces[f"pbinfo_player_mini{suffix}"] = hp_box((140, height), [10, 1, 139, 27], "right", hp)
        hp = None if suffix else [67, 18, 118, 23]
        pieces[f"pbinfo_enemy_mini{suffix}"] = hp_box((140, 31), [0, 0, 128, 27], "left", hp)
        hp = None if suffix else [77, 17, 166, 24]
        pieces[f"pbinfo_enemy_boss{suffix}"] = hp_box((188, 31), [0, 0, 176, 27], "left", hp)
    for side in ("player", "enemy"):
        for suffix in ("", "1", "2"):
            pieces[f"pbinfo_{side}_type{suffix}"] = type_badges(f"pbinfo_{side}_type{suffix}")

    for name in ("party_bg", "party_bg_double", "party_bg_double_manage"):
        pieces[name] = party_background()
    pieces["party_exp_bar"] = level_tab()
    pieces["pokelocke_button"] = button()
    pieces["pokelocke_corners"] = corners()
    pieces["pokelocke_move_frame"] = move_frame()
    pieces["pokelocke_move_face"] = move_face()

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
