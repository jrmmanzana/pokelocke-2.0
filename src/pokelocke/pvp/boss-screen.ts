/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { allAbilities, allMoves } from "#data/data-lists";
import { getPokeballName } from "#data/pokeball";
import { BattlerIndex } from "#enums/battler-index";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import { getLook, OfficeScreen } from "#pokelocke/pvp/office-screen";
import type { BattleView, BossAsk, FoeView, MoveOption, PokemonView } from "#pokelocke/pvp/protocol";
import { BattleButton } from "#pokelocke/ui/battle-button";
import { createHpBar } from "#pokelocke/ui/hp-bar";
import { addSpeciesIcon } from "#pokelocke/ui/icons";
import { MoveButton } from "#pokelocke/ui/move-button";
import type { Move } from "#types/move-types";
import { addWindow } from "#ui/ui-theme";
import { getLocalizedSpriteKey } from "#utils/common";

const BOTTOM = 132;
const MOVE = { width: 118, height: 22 };
const CARD = { width: 150, height: 34 };

function waitFor(ms: number): Promise<void> {
  return new Promise(resolve => globalScene.time.delayedCall(ms, resolve));
}

/** Laid out like the buttons of the main player, see `CommandUiHandler`. */
const MENU = { x: 205, width: 55, height: 21, spacingX: 57, spacingY: 23 };
const COLORS = { fight: 0xd04848, middle: 0xc88820, pokemon: 0x389858, leave: 0x4878c8 };

type Step =
  | { kind: "menu" }
  | { kind: "moves" }
  | { kind: "target"; option: MoveOption }
  | { kind: "ball" }
  /** @param isLooking - Whether there is nothing to pick, only to look at */
  | { kind: "team"; isLooking: boolean };

/** The controls of the boss player, below the battle that `BattleStage` acts out. */
export class BossScreen extends OfficeScreen {
  private message: Phaser.GameObjects.Text | null = null;
  /** How much of the message has been written. */
  private typed = Number.POSITIVE_INFINITY;
  private step: Step = { kind: "menu" };
  private askId = "";

  // #region Input

  public update(): void {
    const ask = this.getAsk();
    if ((ask?.id ?? "") !== this.askId) {
      this.askId = ask?.id ?? "";
      this.setStep({ kind: "menu" });
      if (ask && this.isWaiting) {
        globalScene.ui.playSelect();
      }
    }
    if (((ask && hasOwnScreen(ask)) || this.guest.hasNews) && this.isWaiting) {
      this.finish();
      return;
    }
    if (this.guest.view) {
      this.leavePages();
    }
    this.updatePage();
    if (this.isWaiting) {
      this.refresh();
    }
  }

  private getAsk(): BossAsk | undefined {
    return this.guest.asks[0];
  }

  private setStep(step: Step): void {
    const ask = this.getAsk();
    // Somebody has to come in, so there is nothing else to do.
    this.step = ask?.moves.length === 0 && !hasOwnScreen(ask) ? { kind: "team", isLooking: false } : step;
    this.cursor = 0;
  }

  private go(step: Step): void {
    this.setStep(step);
    this.refresh();
  }

  protected cancel(): void {
    if (this.closePage()) {
      return;
    }
    if (!this.guest.view || this.guest.problem) {
      this.finish();
    } else if (this.step.kind !== "menu" && !(this.step.kind === "team" && this.getAsk()?.moves.length === 0)) {
      this.go({ kind: this.step.kind === "target" ? "moves" : "menu" });
    }
  }

  // #endregion
  // #region Drawing

  protected draw(): void {
    const { view, problem, text } = this.guest;
    this.items = [];
    this.message = null;
    if (!view || problem || this.isNotebookOpen) {
      this.drawPage();
      return;
    }

    view.foes.forEach((foe, index) => this.drawSeen(foe, index));
    const ask = this.getAsk();
    if (ask && view.allyPlan) {
      this.drawPlan(view.allyPlan);
    }
    if (this.step.kind === "team") {
      this.drawTeam(view, ask);
    } else if (!ask) {
      this.drawMessage(text || (view.trainer ? `${view.trainer}. ${view.place}` : view.place));
      this.addButton(252, BOTTOM + 2, 64, "Pokemon", () => this.go({ kind: "team", isLooking: true }));
      if (this.guest.mode === "boss") {
        this.addButton(252, BOTTOM + 17, 64, "Notebook", () => this.openNotebook());
      }
      this.addButton(252, BOTTOM + 32, 64, "Leave", () => this.finish());
    } else if (this.step.kind === "ball") {
      this.drawBalls(ask);
    } else if (this.step.kind === "target") {
      this.drawTargets(view, ask, this.step.option);
    } else if (this.step.kind === "moves") {
      this.drawMoves(view, ask);
    } else {
      this.drawMenu(view, ask);
    }
  }

  /** The same four buttons that the main player has, as far as they make sense here. */
  private drawMenu(view: BattleView, ask: BossAsk): void {
    this.panel(0, BOTTOM, 320, 48, 0x32375a, 0x101018);
    this.add(addWindow(0, BOTTOM, MENU.x - 3, 48));
    this.text(10, BOTTOM + 8, `What will\n${view.own[ask.slot].name} do?`, 96);
    const isBoss = this.guest.mode === "boss";
    const hasBall = !!ask.balls && ask.balls.length > 0;
    this.addMenuButton("Fight", COLORS.fight, () => this.go({ kind: "moves" }));
    if (isBoss) {
      this.addMenuButton("Notebook", COLORS.middle, () => this.openNotebook());
    } else {
      this.addMenuButton("Ball", COLORS.middle, hasBall ? () => this.go({ kind: "ball" }) : null);
    }
    this.addMenuButton("Pokemon", COLORS.pokemon, () =>
      this.go({ kind: "team", isLooking: ask.switches.length === 0 }),
    );
    this.addMenuButton("Leave", COLORS.leave, () => this.finish());
  }

  /** @param action - What it does, or `null` if it is there but does not work right now */
  private addMenuButton(label: string, color: number, action: (() => void) | null): void {
    const index = this.items.length;
    const x = MENU.x + (index % 2) * MENU.spacingX;
    const y = BOTTOM + 2 + Math.floor(index / 2) * MENU.spacingY;
    const { width, height } = MENU;
    const button = new BattleButton(x, y, width, height, label.toUpperCase(), color).setSelected(this.isNextSelected);
    this.add(button.setAlpha(action ? 1 : 0.5));
    this.items.push({ x, y, width, height, action: action ?? (() => globalScene.ui.playError()) });
  }

  /** What the battle has shown of a Pokemon so far. */
  private drawSeen(foe: FoeView, index: number): void {
    const seen = foe.movesShown.map(id => allMoves[id].name);
    if (foe.ability !== null) {
      seen.unshift(allAbilities[foe.ability].name);
    }
    if (seen.length === 0) {
      return;
    }
    const y = index * 9;
    const text = this.text(4, y, `${foe.name}: ${seen.join(", ")}`, 42, TextStyle.MESSAGE);
    text.setScale(Math.min(text.scaleX, (text.scaleX * 230) / text.displayWidth), text.scaleY);
    const strip = this.panel(0, y, text.displayWidth + 8, 9, 0x202438, 0x101018).setAlpha(0.8);
    this.layer.moveBelow<Phaser.GameObjects.GameObject>(strip, text);
  }

  /** What the friend on the same side has picked. */
  private drawPlan(plan: string): void {
    const text = this.text(4, 0, `Your friend - ${plan}`, 48, TextStyle.MESSAGE).setColor("#88f0a8");
    text.setY(BOTTOM - 21);
    const strip = this.panel(0, BOTTOM - 21, text.displayWidth + 8, 10, 0x202438, 0x101018).setAlpha(0.85);
    this.layer.moveBelow<Phaser.GameObjects.GameObject>(strip, text);
  }

  private drawMessage(text: string): void {
    this.add(addWindow(0, BOTTOM, 320, 48));
    this.message = this.text(10, BOTTOM + 8, text.slice(0, this.typed), 96).setWordWrapWidth(1780);
  }

  /** Write a message letter by letter, and leave some time to read it. */
  public async type(text: string): Promise<void> {
    this.typed = 0;
    while (this.typed < text.length) {
      await waitFor(20);
      this.typed++;
      if (this.message?.active) {
        this.message.setText(text.slice(0, this.typed));
      }
    }
    this.typed = Number.POSITIVE_INFINITY;
    await waitFor(300);
  }

  private drawBottom(line: string): void {
    this.panel(0, BOTTOM, 320, 48, 0x32375a, 0x101018);
    if (line) {
      const text = this.text(4, BOTTOM - 10, line, 48, TextStyle.MESSAGE);
      text.setScale(Math.min(text.scaleX, (text.scaleX * 164) / text.displayWidth), text.scaleY);
      const strip = this.panel(0, BOTTOM - 10, text.displayWidth + 8, 10, 0x202438, 0x101018).setAlpha(0.85);
      this.layer.moveBelow<Phaser.GameObjects.GameObject>(strip, text);
    }
  }

  private drawMoves(view: BattleView, ask: BossAsk): void {
    const pokemon = view.own[ask.slot];
    const selected = ask.moves.at(this.cursor);
    this.drawBottom(selected?.problem ?? "");
    ask.moves.forEach((option, index) => {
      const known = pokemon.moves[option.index];
      const move = allMoves[known?.id ?? MoveId.STRUGGLE];
      const x = 3 + (index % 2) * (MOVE.width + 1);
      const y = BOTTOM + 2 + Math.floor(index / 2) * (MOVE.height + 1);
      const button = new MoveButton(x, y, MOVE.width, MOVE.height, {
        name: move.name,
        type: move.type,
        pp: known ? `${known.pp}/${known.maxPp}` : "-",
        isOutOfPp: known?.pp === 0,
      });
      this.add(button.setAlpha(option.problem ? 0.5 : 1).setSelected(index === this.cursor));
      this.items.push({ x, y, ...MOVE, action: () => this.pickMove(ask, option) });
    });
    if (selected) {
      const known = pokemon.moves[selected.index];
      this.drawMoveInfo(allMoves[known?.id ?? MoveId.STRUGGLE], known ? `${known.pp}/${known.maxPp}` : "--");
    }
  }

  /** The numbers of a move, where the main player has them as well. */
  private drawMoveInfo({ type, category, power, accuracy }: Move, pp: string): void {
    const top = BOTTOM + 12;
    this.image(263, top, getLocalizedSpriteKey("types"), PokemonType[type].toLowerCase()).setScale(0.8);
    this.image(295, top, "categories", MoveCategory[category].toLowerCase());
    const numbers = [
      ["PP", pp],
      ["POWER", power > 0 ? `${power}` : "---"],
      ["ACCURACY", accuracy > 0 ? `${accuracy}` : "---"],
    ];
    numbers.forEach(([label, value], index) => {
      const y = top + 10 + index * 8;
      this.text(248, y, label, 52, TextStyle.MESSAGE).setOrigin(0, 0.5);
      this.text(311, y, value, 52, TextStyle.MESSAGE).setOrigin(1, 0.5);
    });
  }

  private pickMove(ask: BossAsk, option: MoveOption): void {
    if (option.problem) {
      globalScene.ui.playError();
    } else if (option.targets.length > 1) {
      this.go({ kind: "target", option });
    } else {
      this.guest.choose(ask, { kind: "move", index: option.index, targets: option.targets[0] ?? [] });
    }
  }

  private drawBalls(ask: BossAsk): void {
    this.drawBottom("Which ball? You throw it at your own encounter.");
    ask.balls?.forEach(({ ball, count }, index) =>
      this.addButton(
        6 + (index % 2) * 122,
        BOTTOM + 3 + Math.floor(index / 2) * 15,
        118,
        `${getPokeballName(ball)} x${count}`,
        () => this.guest.choose(ask, { kind: "ball", ball }),
      ),
    );
    this.addButton(252, BOTTOM + 27, 64, "Back", () => this.go({ kind: "menu" }));
  }

  private drawTargets(view: BattleView, ask: BossAsk, option: MoveOption): void {
    this.drawBottom("On whom?");
    const isCoop = view.allyPlan !== undefined;
    option.targets.forEach((targets, index) => {
      const [target] = targets;
      const pokemon: PokemonView | undefined =
        view.foes.find(({ battlerIndex }) => battlerIndex === target)
        ?? view.own.find(({ slot }) => slot === target % BattlerIndex.ENEMY);
      const isFoe = view.foes.some(({ battlerIndex }) => battlerIndex === target);
      const label = `${pokemon?.name ?? "?"}${isFoe ? "" : isCoop ? " (your side)" : " (yours)"}`;
      this.addButton(6 + (index % 2) * 122, BOTTOM + 6 + Math.floor(index / 2) * 21, 118, label, () =>
        this.guest.choose(ask, { kind: "move", index: option.index, targets }),
      );
    });
    this.addButton(252, BOTTOM + 27, 64, "Back", () => this.go({ kind: "moves" }));
  }

  private drawTeam(view: BattleView, ask: BossAsk | undefined): void {
    const isLooking = this.step.kind === "team" && this.step.isLooking;
    const mustPick = ask?.moves.length === 0;
    this.panel(4, 4, 312, 125, 0x202438, 0x101018).setAlpha(0.95);
    const title =
      isLooking || !ask
        ? this.guest.mode === "watch"
          ? "Your friend's team"
          : "Your team"
        : mustPick
          ? "Who comes in?"
          : `Who comes in for ${view.own[ask.slot].name}?`;
    this.text(10, 6, title, 60, TextStyle.MESSAGE);
    view.own.forEach((pokemon, index) => {
      const x = 8 + (index % 2) * (CARD.width + 4);
      const y = 18 + Math.floor(index / 2) * (CARD.height + 2);
      const canPick = !isLooking && !!ask?.switches.includes(pokemon.id) && !this.guest.isComingIn(pokemon.id);
      const isSelected = index === this.cursor;
      this.panel(x, y, CARD.width, CARD.height, canPick ? 0x3878b0 : 0x485070, isSelected ? 0xf8d858 : 0x101018);
      this.add(addSpeciesIcon(x + 18, y + 15, pokemon.speciesId, getLook(pokemon))).setAlpha(pokemon.hp > 0 ? 1 : 0.4);
      const name = this.text(x + 38, y + 2, pokemon.name, 54, TextStyle.MESSAGE);
      name.setScale(Math.min(name.scaleX, (name.scaleX * 62) / name.displayWidth), name.scaleY);
      this.text(x + CARD.width - 4, y + 2, `Lv${pokemon.level}`, 48, TextStyle.MESSAGE).setOrigin(1, 0);
      this.add(createHpBar(x + 38, y + 13, 70, pokemon.hpRatio));
      this.text(x + CARD.width - 4, y + 12, `${pokemon.hp}/${pokemon.maxHp}`, 42, TextStyle.MESSAGE).setOrigin(1, 0);
      pokemon.types.forEach((type, typeIndex) => {
        this.image(
          x + 46 + typeIndex * 18,
          y + 27,
          getLocalizedSpriteKey("types"),
          PokemonType[type].toLowerCase(),
        ).setScale(0.5);
      });
      if (pokemon.status !== StatusEffect.NONE) {
        this.image(x + 92, y + 27, getLocalizedSpriteKey("statuses"), StatusEffect[pokemon.status].toLowerCase());
      }
      if (pokemon.slot !== null || pokemon.isAllys) {
        const tag = [pokemon.isAllys ? "Friend's" : "", pokemon.slot === null ? "" : "In battle"].filter(Boolean);
        this.text(x + CARD.width - 4, y + 23, tag.join(", "), 42, TextStyle.MESSAGE).setOrigin(1, 0);
      }
      const action = () => {
        if (canPick && ask) {
          this.guest.choose(ask, { kind: "switch", pokemonId: pokemon.id });
        } else {
          globalScene.ui.playError();
        }
      };
      this.items.push({ x, y, ...CARD, action });
    });

    this.drawBottom("");
    const shown = view.own[this.cursor];
    if (shown) {
      const moves = shown.moves.map(({ id, pp }) => `${allMoves[id].name} (${pp})`);
      this.text(6, BOTTOM + 3, moves.slice(0, 2).join("   "), 54, TextStyle.MESSAGE);
      this.text(6, BOTTOM + 14, moves.slice(2).join("   "), 54, TextStyle.MESSAGE);
      const extras = [allAbilities[shown.ability].name, ...shown.items];
      this.text(6, BOTTOM + 29, extras.join("  -  "), 54, TextStyle.MESSAGE);
    }
    if (!mustPick) {
      this.addButton(252, BOTTOM + 27, 64, "Back", () => this.go({ kind: "menu" }));
    }
  }

  // #endregion
}

/** Whether a decision is made on another screen than this one. */
export function hasOwnScreen({ starter, question, menu, loot }: BossAsk): boolean {
  return !!starter || !!question || !!menu || !!loot;
}
