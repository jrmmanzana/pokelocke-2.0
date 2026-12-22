#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Pokelocke contributors
#
# SPDX-License-Identifier: AGPL-3.0-only
"""Draws the skin that replaces the engine's windows, HP boxes and party slots.

Every piece keeps the size and frame layout of the texture it stands in for.
The pieces are stacked in one image, and `ui-skin.json` lists where each of them is.
Run from the repository root; needs Pillow and the `assets` submodule.
"""

import json
from pathlib import Path

from PIL import Image, ImageDraw

ENGINE = Path("assets/images/ui")
OUT = Path("src/pokelocke/assets")
INK = (20, 24, 44, 255)
NAVY = (36, 44, 80, 255)
NAVY_DARK = (28, 34, 64, 255)
NAVY_LIGHT = (62, 74, 124, 255)
WHITE = (248, 248, 248, 255)
CLEAR = (0, 0, 0, 0)
# Border colours, by the window type that players can pick in the settings.
ACCENTS = [(190, 206, 246, 255), (120, 216, 176, 255), (240, 240, 244, 255), (248, 208, 104, 255), (150, 156, 176, 255)]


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
    d.rounded_rectangle([inner, inner, 23 - inner, 23 - inner], 3, fill=INK)
    d.rounded_rectangle([inner + 1, inner + 1, 22 - inner, 22 - inner], 2, fill=NAVY)
    return img


def message_bar(size, accent):
    img = Image.new("RGBA", size, NAVY)
    d = ImageDraw.Draw(img)
    right, bottom = size[0] - 1, size[1] - 1
    d.line([0, 0, right, 0], fill=INK)
    d.rectangle([0, 1, right, 2], fill=accent)
    d.line([0, 3, right, 3], fill=INK)
    d.line([0, 4, right, 4], fill=NAVY_LIGHT)
    d.rectangle([0, bottom - 1, right, bottom], fill=NAVY_DARK)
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
    ImageDraw.Draw(img).rounded_rectangle(box, 2, fill=INK, outline=(110, 124, 172, 255))


def hp_box(size, box, hp=None, exp=None):
    img = card(size, box, NAVY, ACCENTS[0], 5, light=NAVY_LIGHT)
    if hp:
        groove(img, hp)
    if exp:
        ImageDraw.Draw(img).rectangle(exp, fill=INK)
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


def slot(size, state):
    """A party slot: normal, fainted or about to be swapped, each of them with and without the cursor."""
    fill, border = {
        "normal": (NAVY, (104, 120, 176, 255)),
        "fainted": ((74, 40, 62, 255), (150, 84, 108, 255)),
        "swap": ((36, 84, 84, 255), (96, 196, 164, 255)),
    }[state]
    plain = card(size, [0, 0, size[0] - 1, size[1] - 1], fill, border, 5, light=shade(fill, 1.35))
    lit = shade(fill, 1.5)
    chosen = card(size, [0, 0, size[0] - 1, size[1] - 1], lit, ACCENTS[3], 5, light=shade(lit, 1.25))
    return [plain, chosen]


def slots(size):
    return stack([image for state in ("normal", "fainted", "swap") for image in slot(size, state)])


def small_button(size):
    box = [0, 0, size[0] - 1, size[1] - 1]
    return stack([card(size, box, NAVY, (104, 120, 176, 255), 4), card(size, box, (86, 100, 160, 255), ACCENTS[3], 4)])


def party_background():
    img = Image.new("RGBA", (320, 180), (72, 104, 176, 255))
    px = img.load()
    for y in range(180):
        for x in range(320):
            if (x + y) // 12 % 2:
                px[x, y] = (80, 114, 188, 255)
    return img


def button():
    """A button to be tinted: light on top, darker at the foot."""
    img = Image.new("RGBA", (16, 16), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 15, 15], 4, fill=(48, 48, 56, 255))
    d.rounded_rectangle([1, 1, 14, 14], 3, fill=(176, 176, 176, 255))
    d.rounded_rectangle([1, 1, 14, 12], 3, fill=(255, 255, 255, 255))
    return img


def button_ring():
    img = Image.new("RGBA", (16, 16), CLEAR)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 15, 15], 4, outline=WHITE, width=2)
    return img


def main():
    pieces = {}
    for index, accent in enumerate(ACCENTS, 1):
        for suffix, thickness in (("", 2), ("_thin", 1), ("_xthin", 1)):
            pieces[f"window_{index}{suffix}"] = window(accent, thickness)
    pieces["bg"] = stack([message_bar((320, 48), accent) for accent in ACCENTS])
    pieces["overlay_message"] = message_bar((512, 96), ACCENTS[0])
    pieces["namebox"] = row([card((20, 20), [0, 0, 19, 19], NAVY, accent, 5) for accent in ACCENTS])

    pieces["pbinfo_player"] = hp_box((130, 42), [6, 1, 127, 41], [67, 18, 118, 23], [31, 38, 117, 41])
    pieces["pbinfo_player_stats"] = hp_box((130, 42), [6, 1, 127, 41])
    for name in ("pbinfo_player_mini", "pbinfo_player_mini_stats"):
        height = Image.open(ENGINE / f"{name}.png").height
        pieces[name] = hp_box((130, height), [10, 1, 129, 26], None if "stats" in name else [67, 18, 118, 23])
    pieces["pbinfo_enemy_mini"] = hp_box((130, 31), [0, 0, 118, 26], [57, 18, 108, 23])
    pieces["pbinfo_enemy_mini_stats"] = hp_box((130, 31), [0, 0, 118, 26])
    pieces["pbinfo_enemy_boss"] = hp_box((178, 31), [0, 0, 166, 26], [67, 17, 156, 24])
    pieces["pbinfo_enemy_boss_stats"] = hp_box((178, 31), [0, 0, 166, 26])
    for side in ("player", "enemy"):
        for suffix in ("", "1", "2"):
            pieces[f"pbinfo_{side}_type{suffix}"] = type_badges(f"pbinfo_{side}_type{suffix}")

    for name in ("party_bg", "party_bg_double", "party_bg_double_manage"):
        pieces[name] = party_background()
    pieces["party_slot"] = slots((175, 24))
    pieces["party_slot_main"] = slots((110, 49))
    pieces["party_slot_main_short"] = slots((110, 41))
    pieces["party_cancel"] = small_button((52, 16))
    pieces["pokelocke_button"] = button()
    pieces["pokelocke_button_ring"] = button_ring()

    # Next to each other in columns, which keeps the image within what every graphics card can load.
    limit, x, y, width = 1024, 0, 0, 0
    places = {}
    for name, piece in sorted(pieces.items(), key=lambda entry: (-entry[1].width, entry[0])):
        engine_file = ENGINE / ("windows" if name.startswith("window_") else "") / f"{name}.png"
        if engine_file.exists():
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
