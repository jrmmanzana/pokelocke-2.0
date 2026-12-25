import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { BiomeId } from "#enums/biome-id";
import { getBiomeKey } from "#field/arena";
import { visitFriend } from "#pokelocke/coop/friend-visit";
import { isPartners } from "#pokelocke/coop/owners";
import { closePartnerTown, isPartnerBusy, openPartnerTown, startPartnerEvolutions } from "#pokelocke/coop/partner-town";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { getPokelockeDeathBoxMessage } from "#pokelocke/run/death-box";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { openBag } from "#pokelocke/town/bag-visit";
import { visitMart } from "#pokelocke/town/mart-visit";
import { startTraining, visitPc } from "#pokelocke/town/pc-visit";
import { healParty, visitPokemonCenter } from "#pokelocke/town/pokemon-center";
import type { TownVisitResult } from "#pokelocke/town/town-visit";
import { confirmChoice, say } from "#pokelocke/ui/menu";
import { type TownPlace, TownScreen } from "#pokelocke/ui/town-screen";

/** `"arrive"` for a new visit, or where to go back to after an interruption. */
type TownEntrance = "arrive" | "square" | "mart" | "pc";

/** The prep hub between challenges. */
export class PokelockeTownPhase extends Phase {
  public readonly phaseName = "PokelockeTownPhase";
  private readonly entrance: TownEntrance;

  constructor(entrance: TownEntrance = "arrive") {
    super();
    this.entrance = entrance;
  }

  private get session(): PokelockeSessionData {
    return globalScene.pokelocke!;
  }

  public override start(): void {
    super.start();
    void this.run();
  }

  private async run(): Promise<void> {
    const next = peekNextPokelockeBattle(this.session);
    if (next) {
      this.session.currentLevelCap = Math.max(this.session.currentLevelCap, next.node.levelCap);
    }
    globalScene.updateMoneyText();
    if (this.entrance === "arrive") {
      this.session.progress.inPrep = true;
      await this.enterTown();
      if (globalScene.gameData.pokelocke.autoHeal ?? true) {
        healParty();
      }
      await globalScene.gameData.saveAll(true);
    }

    // Winning against a trainer turns the menu off, and only the next battle would turn it on again.
    globalScene.disableMenu = false;

    const screen = new TownScreen(this.session);
    if (this.entrance === "arrive" && next?.node.kind === PokelockeNodeKind.ELITE_FOUR) {
      await say(
        "This is your last stop. The team you head out with faces the Elite Four and the Champion without another visit to town.",
      );
    }

    const { autoLevel } = globalScene.gameData.pokelocke;
    // Training interrupts the visit, so a friend cannot ask for it. Their team trains as soon as it arrives.
    if (this.entrance === "arrive" && startTraining(this.session, pokemon => !!autoLevel || isPartners(pokemon))) {
      return this.interrupt(screen, "square");
    }
    openPartnerTown(this.session);

    // An evolution or a training session interrupted this visit, so pick up where it left off.
    let place: TownPlace | null = this.entrance === "mart" || this.entrance === "pc" ? this.entrance : null;
    while (true) {
      place ??= await screen.ask();
      if (place === "leave") {
        if (await this.confirmDeparture()) {
          closePartnerTown();
          // Whoever came out of the box since then has some catching up to do.
          startPartnerEvolutions(this.session);
          startTraining(this.session, isPartners);
          screen.close();
          return this.end();
        }
      } else if ((await this.visit(place)) === "left") {
        return this.interrupt(screen, place === "mart" || place === "pc" ? place : "square");
      }
      place = null;
    }
  }

  /** Make way for what was queued, and come back afterwards. */
  private interrupt(screen: TownScreen, entrance: TownEntrance): void {
    globalScene.phaseManager.unshiftNew("PokelockeTownPhase", entrance);
    screen.close();
    this.end();
  }

  /** Flip a switch. Turning one on does its work right away, not just in the next town. */
  private async toggle(name: "autoHeal" | "autoLevel"): Promise<TownVisitResult> {
    const { gameData } = globalScene;
    const isOn = !(gameData.pokelocke[name] ?? name === "autoHeal");
    gameData.pokelocke[name] = isOn;
    if (isOn && name === "autoHeal") {
      healParty();
    }
    await gameData.saveAll(true);
    return isOn && name === "autoLevel" && startTraining(this.session) ? "left" : "stay";
  }

  private async visit(place: Exclude<TownPlace, "leave">): Promise<TownVisitResult> {
    switch (place) {
      case "center":
        await visitPokemonCenter();
        await say("Your party is back in perfect shape!");
        return "stay";
      case "autoHeal":
      case "autoLevel":
        return this.toggle(place);
      case "mart":
        return visitMart(this.session);
      case "pc":
        return visitPc(this.session);
      case "bag":
        return openBag(this.session);
      case "friend":
        await visitFriend(this.session);
        return "stay";
      case "memorial":
        await say(getPokelockeDeathBoxMessage(this.session));
        return "stay";
    }
  }

  private async confirmDeparture(): Promise<boolean> {
    const host = getPvpHost();
    if (isPartnerBusy() && !host?.isGuestHere) {
      await say(`Your friend isn't here, and the run waits for them. Room code: ${host?.code}`);
      return false;
    }
    if (
      isPartnerBusy()
      && !(await confirmChoice("Your friend is not ready yet. Head out anyway?", "Head out", "Wait for them"))
    ) {
      return false;
    }
    const party = globalScene.getPlayerParty();
    const cap = this.session.currentLevelCap;
    const warnings: string[] = [];
    if (party.some(pokemon => pokemon.level < cap && !isPartners(pokemon))) {
      warnings.push(`not everyone is at Lv. ${cap}`);
    }
    if (party.some(pokemon => pokemon.hp < pokemon.getMaxHp())) {
      warnings.push("some of your party is hurt");
    }
    const warning = warnings.join(" and ");
    // Only ask when something may have been forgotten.
    if (warning) {
      const question = `${warning.charAt(0).toUpperCase()}${warning.slice(1)}. Head out anyway?`;
      if (!(await confirmChoice(question, "Head out", "Stay"))) {
        return false;
      }
    }

    const next = peekNextPokelockeBattle(this.session);
    if (next) {
      this.session.progress.visitedTownNodeIds.push(next.node.id);
    }
    return true;
  }

  /** Fade from the last battlefield, if there was one, to the town itself. */
  private async enterTown(): Promise<void> {
    const { ui, arena, arenaBg, arenaPlayer, arenaEnemy, currentBattle } = globalScene;
    if (globalScene.pokelockeStaged && arena.biomeId !== BiomeId.TOWN) {
      await ui.fadeOut(400);
      // Only hidden: the next biome switch still slides the trainer away and destroys it.
      currentBattle.trainer?.setVisible(false);
      globalScene.newArena(BiomeId.TOWN);
      arenaBg.setTexture(`${getBiomeKey(BiomeId.TOWN)}_bg`);
      arenaPlayer.setBiome(BiomeId.TOWN);
      arenaEnemy.setBiome(BiomeId.TOWN);
      await ui.fadeIn(400);
    }
    globalScene.updateBiomeWaveText();
    globalScene.playBgm();
  }
}
