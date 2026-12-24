/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves } from "#data/data-lists";
import { Gender, getGenderColor, getGenderSymbol } from "#data/gender";
import { getTypeRgb } from "#data/type";
import { MoveCategory } from "#enums/move-category";
import type { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { getEditedMoves } from "#pokelocke/pvp/boss-jobs";
import type { PvpGuest } from "#pokelocke/pvp/guest";
import { ItemScreen } from "#pokelocke/pvp/item-screen";
import type {
  BossTeam,
  BossWork,
  DraftJob,
  MemberView,
  MoveEdit,
  NoteView,
  PrepJob,
  TeamView,
} from "#pokelocke/pvp/protocol";
import { addSpeciesIcon, getItemFrame } from "#pokelocke/ui/icons";
import { MoveButton } from "#pokelocke/ui/move-button";
import { createPlate, shrinkToFit } from "#pokelocke/ui/party-card";
import { DARK } from "#pokelocke/ui/screen";
import type { Move } from "#types/move-types";
import { getLocalizedSpriteKey } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const TITLE_HEIGHT = 17;
const FOOT = 162;
const CARD = { y: 21, width: 102, height: 119, spacing: 105 };
const ROW = { x: 4, y: 20, width: 106, height: 16, spacing: 17.5 };
const DETAIL = { x: 113, y: 20, width: 204, height: 139 };
const NOTE = { width: 156, height: 44, spacing: 46, perPage: 6 };
const STAT_NAMES = ["HP", "Atk", "Def", "SpA", "SpD", "Spe"];
/** The Champion's team has a look of its own, so that nobody mistakes it for that of a gym. */
const CHAMPION = { back: 0x17140c, title: 0x2c2410, line: 0xd8b048, text: "#f8d878" };
const REMINDERS: Readonly<Record<BossTeam, string>> = {
  gym: "Used in the next gym",
  champion: "Saved for the final battle",
};

type PrepWork = BossWork & { kind: "prep" };

/** The Champion's ace is whoever was picked first, and is only made one when the team is ready. */
function isAce({ team, members }: PrepJob, index: number): boolean {
  return team === "champion" ? index === 0 : members[index].tera !== null;
}

export function describeMove(move: Move): string {
  const accuracy = move.accuracy > 0 ? `, ${move.accuracy}% accurate` : "";
  return move.category === MoveCategory.STATUS
    ? `${move.name}${accuracy}. ${move.effect}`
    : `${move.name}, ${move.power > 0 ? `${move.power} power` : "power varies"}${accuracy}`;
}

function mix(color: number, share: number): number {
  const channel = (shift: number) => Math.round(((color >> shift) & 255) * share) << shift;
  return channel(16) | channel(8) | channel(0);
}

/** What the boss player looks at and works on between battles. */
export abstract class OfficeScreen extends ItemScreen {
  protected isNotebookOpen = false;
  private notebookPage = 0;
  private jobId = "";
  /** Who is on show during a preparation, and which of their moves is about to be replaced. */
  private shown = 0;
  private slot: number | null = null;
  private readonly loading = new Set<string>();

  constructor(protected readonly guest: PvpGuest) {
    super("boss");
  }

  // #region Pages

  /** Start afresh when there is something new to do. */
  protected updatePage(): void {
    const { job, work } = this.guest;
    const id = job?.id ?? "";
    if (id !== this.jobId) {
      this.jobId = id;
      this.slot = null;
      this.cursor = 0;
      this.shown = work?.kind === "prep" ? work.order[0] : 0;
      if (id) {
        this.isNotebookOpen = false;
        globalScene.ui.playSelect();
      }
    }
  }

  protected openNotebook(): void {
    this.isNotebookOpen = true;
    this.notebookPage = 0;
    this.cursor = 0;
    this.refresh();
  }

  /** @returns Whether there was anything to go back from */
  protected closePage(): boolean {
    if (this.isNotebookOpen) {
      this.isNotebookOpen = false;
    } else if (this.slot === null) {
      return false;
    } else {
      this.slot = null;
    }
    this.cursor = 0;
    this.refresh();
    return true;
  }

  protected drawPage(): void {
    const { problem, job, work } = this.guest;
    if (this.isNotebookOpen) {
      this.drawNotebook();
    } else if (!problem && job?.kind === "draft") {
      this.drawDraft(job);
    } else if (!problem && job?.kind === "prep" && work?.kind === "prep") {
      this.drawPrep(job, work);
    } else {
      this.drawLobby();
    }
  }

  // #endregion
  // #region Lobby

  private drawLobby(): void {
    const { run, code, problem, notice } = this.guest;
    this.image(0, 0, "party_bg").setOrigin(0);
    this.panel(0, 0, 320, TITLE_HEIGHT, DARK.title, DARK.outline);
    this.lightText(8, 2.5, this.guest.mode === "coop" ? "Your run together" : "You play the bosses", 66);
    this.lightText(312, 3.5, `Room ${code}`, 60).setOrigin(1, 0);

    this.add(createPlate({ x: 3, y: 20, width: 314, height: 30 }));
    this.heading(160, 35, problem || notice, 72).setOrigin(0.5);
    if (run && !problem) {
      this.drawTeamPlate(3, 53, run.gym);
      this.drawTeamPlate(162, 53, run.champion);
      this.add(createPlate({ x: 3, y: 109, width: 155, height: 50 }));
      this.drawNumber(42, run.fallen, "Pokemon taken");
      this.drawNumber(118, run.badges, "badges they have");
      this.add(createPlate({ x: 162, y: 109, width: 155, height: 50 }));
      this.heading(170, 112, `Seen so far: ${run.notes.length}`, 54);
      run.notes.slice(0, 7).forEach((note, index) => {
        this.add(addSpeciesIcon(178 + index * 20, 139, note.speciesId, getLook(note)))
          .setScale(0.6)
          .setAlpha(note.isGone ? 0.35 : 1);
      });
      this.addButton(162, FOOT + 1, 76, "Notebook", () => this.openNotebook());
    }
    this.addButton(241, FOOT + 1, 76, "Leave", () => this.finish());
  }

  private drawNumber(x: number, value: number, label: string): void {
    this.lightText(x, 127, `${value}`, 120).setOrigin(0.5);
    this.lightText(x, 145, label, 48).setOrigin(0.5).setAlpha(0.8);
  }

  private drawTeamPlate(x: number, y: number, team: TeamView | null): void {
    this.add(createPlate({ x, y, width: 155, height: 53 }));
    if (!team) {
      this.lightText(x + 77, y + 26, "No more gyms", 54)
        .setOrigin(0.5)
        .setAlpha(0.7);
      return;
    }
    const heading = this.heading(x + 8, y + 4, team.type === null ? "Your Champion team" : team.title, 54);
    if (team.type === null) {
      heading.setColor(CHAMPION.text);
    } else {
      this.image(x + 132, y + 10, getLocalizedSpriteKey("types"), PokemonType[team.type].toLowerCase()).setScale(0.8);
    }
    this.drawTeamRow(x + 6, y + 18, 143, team.members, team.size, team.type === null ? CHAMPION.line : DARK.wellLine);
  }

  /** The Pokemon that a team has, and how many are still to come. */
  private drawTeamRow(
    x: number,
    y: number,
    width: number,
    members: readonly { speciesId: SpeciesId; formIndex: number; gender: Gender }[],
    size: number,
    line: number,
  ): void {
    const spacing = Math.min(26, width / size);
    for (let index = 0; index < size; index++) {
      const member = members.at(index);
      this.panel(x + index * spacing, y, spacing - 2, 24, DARK.well, line);
      const middle = x + (index + 0.5) * spacing - 1;
      if (member && index < members.length) {
        this.add(addSpeciesIcon(middle, y + 11, member.speciesId, getLook(member))).setScale(spacing / 34);
      } else {
        this.lightText(middle, y + 12, "?", 66)
          .setOrigin(0.5)
          .setAlpha(0.4);
      }
    }
  }

  // #endregion
  // #region Drafts

  private drawFrame(team: BossTeam, title: string, type: PokemonType | null): number {
    const color = type === null ? CHAMPION.line : Phaser.Display.Color.GetColor(...getTypeRgb(type));
    const isChampion = team === "champion";
    this.panel(0, 0, 320, 180, isChampion ? CHAMPION.back : mix(color, 0.3), DARK.outline);
    for (let y = TITLE_HEIGHT + 4; y < 180; y += 8) {
      this.add(globalScene.add.rectangle(0, y, 320, 4, isChampion ? 0x1f1a0e : mix(color, 0.36)).setOrigin(0));
    }
    this.panel(0, 0, 320, TITLE_HEIGHT, isChampion ? CHAMPION.title : mix(color, 0.65), DARK.outline);
    this.add(globalScene.add.rectangle(0, TITLE_HEIGHT - 1, 320, 1, color).setOrigin(0));
    const heading = this.lightText(8, 2.5, title, 66);
    if (isChampion) {
      heading.setColor(CHAMPION.text);
    }
    shrinkToFit(heading, 215);
    this.lightText(312, 4, REMINDERS[team], 51).setOrigin(1, 0);
    return color;
  }

  /** Why there is a hurry, and how much time is left. */
  private drawClock(x: number, y: number): void {
    const { countdown } = this.guest;
    if (countdown) {
      const isUrgent = countdown.seconds <= 5;
      this.lightText(x - 22, y, countdown.reason, 51).setOrigin(1, 0.5);
      this.panel(x - 19, y - 8, 19, 16, isUrgent ? 0xb03028 : 0xc89020, 0xffffff);
      this.lightText(x - 9.5, y - 0.5, `${countdown.seconds}`, 78).setOrigin(0.5);
    } else {
      this.lightText(x, y, "No hurry: your friend is still busy.", 51).setOrigin(1, 0.5).setAlpha(0.75);
    }
  }

  private drawDraft(job: DraftJob): void {
    const color = this.drawFrame(job.team, job.title, job.type);
    // Whatever is highlighted counts if time runs out.
    if (
      this.cursor < job.options.length
      && this.guest.work?.kind === "draft"
      && this.guest.work.index !== this.cursor
    ) {
      this.guest.point({ kind: "draft", index: this.cursor });
    }
    const picked = this.guest.work?.kind === "draft" ? this.guest.work.index : 0;
    job.options.forEach((member, index) => {
      const x = 4 + index * CARD.spacing;
      this.drawCard(x, CARD.y, member, index === picked, color);
      const action = () => this.guest.doWork({ kind: "draft", index }, true);
      this.items.push({ x, y: CARD.y, width: CARD.width, height: CARD.height, action });
    });

    this.lightText(
      4,
      143,
      job.team === "gym" ? "Team so far. The gym leader fills the rest." : "Team so far",
      48,
    ).setAlpha(0.8);
    this.drawTeamRow(4, 152, 172, job.picked, job.size, color);
    this.drawClock(316, 151);
    this.addButton(240, FOOT + 1, 76, "Notebook", () => this.openNotebook());
  }

  private drawCard(x: number, y: number, member: MemberView, isSelected: boolean, color: number): void {
    const { width, height } = CARD;
    this.panel(x, y, width, height, DARK.row, isSelected ? 0xffffff : DARK.outline);
    if (isSelected) {
      this.panel(x + 1, y + 1, width - 2, height - 2, DARK.title, 0xf8d858);
    }
    this.panel(x + 4, y + 14, 58, 44, mix(color, 0.5), DARK.outline);
    this.drawPicture(member, x + 33, y + 57, 42);
    this.drawName(x + 5, y + 3, member, width - 10);
    member.types.forEach((type, index) => this.drawType(x + 82, y + 22 + index * 13, type, 0.9));
    if (member.tera !== null) {
      this.lightText(x + 82, y + 51, "Ace: Tera", 45)
        .setOrigin(0.5)
        .setColor(CHAMPION.text);
    }
    this.lightText(x + 5, y + 60, allAbilities[member.ability].name, 51).setColor("#88f0a8");
    this.drawItem(x + 5, y + 69, member.itemId, width - 20);
    member.moves.forEach((moveId, index) => this.drawMoveLine(x + 5, y + 81 + index * 9, moveId, width - 10));
  }

  private drawName(x: number, y: number, { name, gender, level }: MemberView | NoteView, width: number): void {
    const text = shrinkToFit(this.lightText(x, y, name, 60), width - 32);
    this.lightText(x + 1 + text.displayWidth, y, getGenderSymbol(gender), 54).setColor(getGenderColor(gender));
    this.lightText(x + width, y + 0.5, `Lv.${level}`, 51).setOrigin(1, 0);
  }

  private drawType(x: number, y: number, type: PokemonType, scale: number): void {
    this.image(x, y, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase()).setScale(scale);
  }

  private drawItem(x: number, y: number, itemId: string | null, width: number): void {
    if (itemId) {
      this.image(x + 4, y + 4.5, "items", getItemFrame(itemId)).setScale(0.36);
    }
    shrinkToFit(
      this.lightText(x + (itemId ? 11 : 0), y, itemId ? getPokelockeItemLabel(itemId) : "No item", 51),
      width,
    );
  }

  private drawMoveLine(x: number, y: number, moveId: MoveId, width: number): void {
    const { name, type } = allMoves[moveId];
    this.drawType(x + 8, y + 4, type, 0.48);
    shrinkToFit(this.lightText(x + 19, y, name, 51), width - 19);
  }

  /** The front of a Pokemon. Its icon stands in until the picture is there. */
  private drawPicture(member: MemberView, x: number, bottom: number, size: number): void {
    const species = getPokemonSpecies(member.speciesId);
    const isFemale = member.gender === Gender.FEMALE;
    const key = species.getSpriteKey(isFemale, member.formIndex, false, 0);
    if (!globalScene.textures.exists(key) || !globalScene.anims.exists(key)) {
      this.add(addSpeciesIcon(x, bottom - size / 2, member.speciesId, getLook(member)));
      if (!this.loading.has(key)) {
        this.loading.add(key);
        void species.loadAssets(isFemale, member.formIndex, false, 0, true).then(() => {
          if (this.isWaiting) {
            this.refresh();
          }
        });
      }
      return;
    }
    const picture = this.add(globalScene.add.sprite(x, bottom, key).setOrigin(0.5, 1));
    picture.play(key);
    picture.setScale(Math.min(1, size / Math.max(picture.width, picture.height)));
  }

  // #endregion
  // #region Preparation

  private drawPrep(job: PrepJob, work: PrepWork): void {
    const color = this.drawFrame(job.team, job.title, job.type);
    const { order, edits } = work;
    job.members.forEach((member, index) => {
      const y = ROW.y + index * ROW.spacing;
      const place = order.indexOf(index);
      const tag = place === -1 ? "Stays home" : place < job.leads ? "Lead" : isAce(job, index) ? "Ace" : "";
      this.drawRow(y, member, tag, index === this.shown, color);
      const action = () => {
        this.shown = index;
        this.slot = null;
        this.refresh();
      };
      this.items.push({ x: ROW.x, y, width: ROW.width, height: ROW.height, action });
    });
    this.drawDetail(job, work, job.members[this.shown]);

    const place = order.indexOf(this.shown);
    if (place === -1) {
      this.addButton(4, FOOT + 1, 106, "Take along", () => this.takeAlong(job, work));
    } else if (place >= job.leads || job.leads > 1) {
      this.addButton(4, FOOT + 1, 106, "Send out first", () => this.makeLead(work));
    }
    this.lightText(114, FOOT + 3.5, `${job.maxEdits - edits.length} of ${job.maxEdits} move changes left`, 51);
    this.addButton(200, FOOT + 1, 56, "Notebook", () => this.openNotebook());
    this.addButton(260, FOOT + 1, 56, "Done", () => this.guest.doWork(work, true));
  }

  private drawRow(y: number, member: MemberView, tag: string, isShown: boolean, color: number): void {
    const { x, width, height } = ROW;
    const isHome = tag === "Stays home";
    const outline = this.isNextSelected ? 0xffffff : isShown ? 0xf8d858 : DARK.outline;
    this.panel(x, y, width, height, isShown ? mix(color, 0.6) : DARK.row, outline).setAlpha(isHome ? 0.6 : 1);
    this.add(addSpeciesIcon(x + 11, y + 7, member.speciesId, getLook(member)))
      .setScale(0.55)
      .setAlpha(isHome ? 0.5 : 1);
    shrinkToFit(this.lightText(x + 23, y + 3.5, member.name, 54), 48);
    this.lightText(x + width - 4, y + 4, tag, 45)
      .setOrigin(1, 0)
      .setColor(tag === "Lead" ? "#78e8e8" : tag === "Ace" ? CHAMPION.text : "#a8b0d8");
  }

  private drawDetail(job: PrepJob, work: PrepWork, member: MemberView): void {
    const { x, y, width } = DETAIL;
    const left = x + 7;
    this.add(createPlate(DETAIL));
    this.drawPicture(member, x + 31, y + 48, 44);
    this.drawName(x + 58, y + 5, member, width - 66);
    member.types.forEach((type, index) => this.drawType(x + 71 + index * 30, y + 21, type, 0.85));
    if (isAce(job, this.shown)) {
      this.lightText(x + width - 8, y + 16, "Ace: Terastallizes", 45)
        .setOrigin(1, 0)
        .setColor(CHAMPION.text);
    }
    this.lightText(x + 58, y + 28, allAbilities[member.ability].name, 54).setColor("#88f0a8");
    this.drawItem(x + 58, y + 38, member.itemId, 120);
    member.stats.forEach((value, index) => {
      this.lightText(left + index * 32, y + 51, `${STAT_NAMES[index]} ${value}`, 45).setAlpha(0.85);
    });

    const moves = getEditedMoves(member, this.shown, work.edits);
    const editedSlots = work.edits.filter(edit => edit.member === this.shown).map(({ slot }) => slot);
    if (this.slot !== null) {
      this.drawSwaps(job, work, member, moves, this.slot);
      return;
    }
    const canEdit = work.edits.length < job.maxEdits;
    this.heading(left, y + 60, canEdit || editedSlots.length > 0 ? "Click a move to change it" : "Moves", 48);
    moves.forEach((moveId, slot) => {
      const canChange = editedSlots.includes(slot) || (canEdit && this.getSwaps(member, moves, slot).length > 0);
      this.drawMoveButton(slot, moveId, editedSlots.includes(slot), () => {
        if (canChange) {
          this.slot = slot;
          this.cursor = 0;
          this.refresh();
        } else {
          globalScene.ui.playError();
        }
      });
    });
    this.drawMoveNote(moves, job.members.length);
  }

  /** What the move under the cursor does. */
  private drawMoveNote(moves: readonly MoveId[], first: number): void {
    const move = allMoves[moves.at(this.cursor - first) ?? moves[0]];
    if (this.cursor >= first && this.cursor < first + moves.length) {
      this.lightText(DETAIL.x + 7, DETAIL.y + 121, describeMove(move), 48)
        .setWordWrapWidth((DETAIL.width - 14) * 6)
        .setLineSpacing(-4)
        .setMaxLines(2);
    }
  }

  private drawMoveButton(index: number, moveId: MoveId, isNew: boolean, action: () => void): void {
    const width = (DETAIL.width - 16) / 2;
    const x = DETAIL.x + 7 + (index % 2) * (width + 2);
    const y = DETAIL.y + 69 + Math.floor(index / 2) * 26;
    const { name, type, pp } = allMoves[moveId];
    const content = { name: isNew ? `${name} (new)` : name, type, pp: `${pp}` };
    this.add(new MoveButton(x, y, width, 25, content, true).setSelected(this.isNextSelected));
    this.items.push({ x, y, width, height: 25, action });
  }

  private getSwaps(member: MemberView, moves: readonly MoveId[], slot: number): MoveId[] {
    return member.swaps[slot].filter(moveId => !moves.includes(moveId));
  }

  private drawSwaps(job: PrepJob, work: PrepWork, member: MemberView, moves: readonly MoveId[], slot: number): void {
    const { x, y } = DETAIL;
    const original = member.moves[slot];
    const isEdited = moves[slot] !== original;
    this.heading(x + 7, y + 60, `Instead of ${allMoves[moves[slot]].name}:`, 48);
    const change = (moveId: MoveId) => {
      const others = work.edits.filter(edit => edit.member !== this.shown || edit.slot !== slot);
      const edit: MoveEdit = { member: this.shown, slot, moveId };
      this.slot = null;
      this.cursor = this.shown;
      this.guest.doWork({ ...work, edits: moveId === original ? others : [...others, edit] });
    };
    const options = this.getSwaps(member, moves, slot);
    if (isEdited) {
      // Back to how it was, which gives the change back.
      options.splice(2, options.length, original);
    }
    const first = this.items.length;
    options.forEach((moveId, index) => this.drawMoveButton(index, moveId, false, () => change(moveId)));
    this.addButton(x + 7 + 96, y + 101, 93, "Keep it", () => void this.closePage());
    this.drawMoveNote(options, first);
    if (this.cursor < job.members.length) {
      this.lightText(x + 7, y + 123, "Point at a move to read about it.", 48).setAlpha(0.6);
    }
  }

  private makeLead(work: PrepWork): void {
    const order = [this.shown, ...work.order.filter(index => index !== this.shown)];
    this.guest.doWork({ ...work, order });
  }

  /** Whoever came along last makes room. */
  private takeAlong(job: PrepJob, work: PrepWork): void {
    const order = [...work.order];
    order.splice(job.leads, 0, this.shown);
    // The ace was picked first, and stays as long as anybody else can go instead.
    const leaving = order.findLastIndex((index, place) => place > job.leads && index !== 0);
    order.splice(leaving, 1);
    this.guest.doWork({ ...work, order });
  }

  // #endregion
  // #region Notebook

  private drawNotebook(): void {
    const notes = this.guest.run?.notes ?? [];
    const pages = Math.max(1, Math.ceil(notes.length / NOTE.perPage));
    this.notebookPage = Math.min(this.notebookPage, pages - 1);
    this.image(0, 0, "party_bg").setOrigin(0);
    this.panel(0, 0, 320, TITLE_HEIGHT, DARK.title, DARK.outline);
    this.lightText(8, 2.5, "Notebook: what you have seen", 66);
    this.lightText(312, 3.5, `${this.notebookPage + 1}/${pages}`, 60).setOrigin(1, 0);
    if (notes.length === 0) {
      this.lightText(160, 88, "Nothing yet. Every Pokemon you face is written down here.", 60).setOrigin(0.5);
    }
    const from = this.notebookPage * NOTE.perPage;
    notes.slice(from, from + NOTE.perPage).forEach((note, index) => {
      this.drawNote(3 + (index % 2) * (NOTE.width + 2), 21 + Math.floor(index / 2) * NOTE.spacing, note);
    });
    if (this.guest.countdown) {
      this.drawClock(156, FOOT + 8);
    }
    this.addButton(260, FOOT + 1, 56, "Back", () => void this.closePage());
    if (pages > 1) {
      this.addButton(200, FOOT + 1, 56, "Next page", () => {
        this.notebookPage = (this.notebookPage + 1) % pages;
        this.refresh();
      });
    }
  }

  private drawNote(x: number, y: number, note: NoteView): void {
    const { width, height } = NOTE;
    this.add(createPlate({ x, y, width, height }, note.isGone ? "_fnt" : ""));
    this.add(addSpeciesIcon(x + 19, y + 14, note.speciesId, getLook(note)))
      .setScale(0.75)
      .setAlpha(note.isGone ? 0.5 : 1);
    this.drawName(x + 38, y + 4, note, width - 45);
    note.types.forEach((type, index) => this.drawType(x + 47 + index * 19, y + 18.5, type, 0.52));
    const ability = note.ability === null ? "Ability unknown" : allAbilities[note.ability].name;
    shrinkToFit(this.lightText(x + 78, y + 14, ability, 48).setColor("#88f0a8"), 40);
    shrinkToFit(
      this.lightText(x + width - 7, y + 14, note.place, 45)
        .setOrigin(1, 0)
        .setAlpha(0.7),
      32,
    );
    const moves = note.moves.length > 0 ? note.moves.map(id => allMoves[id].name).join(", ") : "No moves seen";
    this.lightText(x + 7, y + 24, moves, 48)
      .setWordWrapWidth((width - 14) * 6)
      .setLineSpacing(-5)
      .setMaxLines(2);
    this.lightText(x + 5, y + 1, note.isGone ? "Lost" : "", 45).setColor("#f88870");
  }

  // #endregion
}

export function getLook({
  gender,
  formIndex,
  shiny = false,
  variant = 0,
}: {
  gender: Gender;
  formIndex: number;
  shiny?: boolean;
  variant?: number;
}) {
  return { female: gender === Gender.FEMALE, formIndex, shiny, variant };
}
