import { PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { type EvolutionItem, pokemonEvolutions } from "#balance/pokemon-evolutions";
import { allMoves } from "#data/data-lists";
import { BiomeId } from "#enums/biome-id";
import { LearnMoveType } from "#enums/learn-move-type";
import { UiMode } from "#enums/ui-mode";
import { getBiomeKey } from "#field/arena";
import type { PlayerPokemon } from "#field/pokemon";
import { useMedicineMenu } from "#phases/pokelocke-medicine-phase";
import {
  equipPokelockeHeldItem,
  getPokelockeBagQuantity,
  getPokelockeHeldItemSlot,
  unequipPokelockeHeldItem,
} from "#pokelocke/items/bag";
import { getPokelockeItemDefinition, getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { getPokelockeDeathBoxMessage } from "#pokelocke/run/death-box";
import { depositPokemon, loadBoxPokemon, withdrawPokemon } from "#pokelocke/run/living-box";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getNextChallenge, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { buyPokelockeItem, getHeldItemStock, getMartStock } from "#pokelocke/town/shop-inventory";
import { getTmsOnSale } from "#pokelocke/town/tm-stock";
import { hasTownUpgrade } from "#pokelocke/town/town-upgrades";
import { choose, confirmChoice, getTypeName, InfoPanel, type MenuOption, say } from "#pokelocke/ui/menu";
import { SummaryUiMode } from "#ui/summary-ui-handler";
import { formatMoney } from "#utils/common";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import i18next from "i18next";

const RELEARN_PRICE = 500;
const EVOLUTION_PRICE = 2000;

type TownAction = "depart" | "heal" | "train" | "party" | "bag" | "shops" | "deathBox";
type ShopAction = "mart" | "held" | "tm" | "evolution" | "relearner";

/** `"left"` means other phases must run before the town menu can come back. */
type MenuResult = "stay" | "left";

/** The prep hub between challenges. */
export class PokelockeTownPhase extends Phase {
  public readonly phaseName = "PokelockeTownPhase";
  /** Whether the player has just got here, rather than returning from a town service. */
  private readonly arriving: boolean;
  private panel: InfoPanel | null = null;

  constructor(arriving = false) {
    super();
    this.arriving = arriving;
  }

  private get session(): PokelockeSessionData {
    return globalScene.pokelocke!;
  }

  public override start(): void {
    super.start();
    void this.run();
  }

  public override end(): void {
    this.closePanel();
    super.end();
  }

  private async run(): Promise<void> {
    const next = peekNextPokelockeBattle(this.session);
    if (next) {
      this.session.currentLevelCap = Math.max(this.session.currentLevelCap, next.node.levelCap);
    }
    globalScene.updateMoneyText();

    if (this.arriving) {
      this.session.progress.inPrep = true;
      await this.enterTown();
      await this.save();
      if (next?.node.kind === PokelockeNodeKind.ELITE_FOUR) {
        await say(
          "This is your final draft. The team you leave with faces the Elite Four and the Champion without another visit to town.",
        );
      }
    }

    while (true) {
      this.showPanel();
      const action = await choose<TownAction>("What would you like to do?", [
        { label: "Heal party", value: "heal" },
        { label: "Train to cap", value: "train" },
        { label: "Party & box", value: "party" },
        { label: "Bag", value: "bag" },
        { label: "Shops", value: "shops" },
        { label: "Death box", value: "deathBox" },
        { label: "Depart", value: "depart" },
      ]);

      if (action === "depart") {
        if (await this.tryDepart()) {
          return this.end();
        }
        continue;
      }
      if ((await this.perform(action)) === "left") {
        globalScene.phaseManager.unshiftNew("PokelockeTownPhase");
        return this.end();
      }
    }
  }

  private async perform(action: Exclude<TownAction, "depart">): Promise<MenuResult> {
    switch (action) {
      case "heal":
        globalScene.phaseManager.unshiftNew("PartyHealPhase", true);
        return "left";
      case "train":
        return this.train();
      case "party":
        await this.managePokemon();
        return "stay";
      case "bag":
        await this.openBag();
        return "stay";
      case "shops":
        return this.visitShops();
      case "deathBox":
        await say(getPokelockeDeathBoxMessage(this.session));
        return "stay";
    }
  }

  // #region Departure

  private async tryDepart(): Promise<boolean> {
    const party = globalScene.getPlayerParty();
    const cap = this.session.currentLevelCap;
    const warnings: string[] = [];
    if (party.some(pokemon => pokemon.level < cap)) {
      warnings.push(`not everyone has trained to Lv. ${cap}`);
    }
    if (party.some(pokemon => pokemon.hp < pokemon.getMaxHp())) {
      warnings.push("some of your party is hurt");
    }

    const question = warnings.length > 0 ? `Leave now? ${capitalize(warnings.join(" and "))}.` : "Ready to leave town?";
    if (!(await confirmChoice(question, "Leave", "Stay"))) {
      return false;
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

  private async save(): Promise<void> {
    await globalScene.gameData.saveAll(true);
  }

  // #endregion
  // #region Training

  private async train(): Promise<MenuResult> {
    const cap = this.session.currentLevelCap;
    const party = globalScene.getPlayerParty();
    const trainees = party.filter(pokemon => pokemon.level < cap);
    if (trainees.length === 0) {
      await say(`Everyone is already at the Lv. ${cap} cap.`);
      return "stay";
    }

    const chosen = await choose<PlayerPokemon[] | null>("Who should train?", [
      { label: "Everyone", value: trainees },
      ...trainees.map(pokemon => ({ label: describe(pokemon), value: [pokemon] })),
      { label: "Back", value: null },
    ]);
    if (!chosen) {
      return "stay";
    }
    for (const pokemon of chosen) {
      globalScene.phaseManager.unshiftNew("PokelockeLevelUpPhase", party.indexOf(pokemon), cap);
    }
    return "left";
  }

  // #endregion
  // #region Party and box

  private async managePokemon(): Promise<void> {
    while (true) {
      const party = globalScene.getPlayerParty();
      const box = this.session.livingBox;
      const choice = await choose<{ party?: PlayerPokemon; box?: number } | null>(
        `Party ${party.length}/${PLAYER_PARTY_MAX_SIZE}, box ${box.length}.`,
        [
          ...party.map(pokemon => ({ label: describe(pokemon), value: { party: pokemon } })),
          ...box.map((data, index) => ({
            label: `[Box] ${data.nickname ? decodeNickname(data.nickname) : getPokemonSpecies(data.species).getName()} Lv. ${data.level}`,
            value: { box: index },
          })),
          { label: "Back", value: null },
        ],
      );
      if (!choice) {
        return;
      }
      if (choice.party) {
        await this.managePartyMember(choice.party);
      } else {
        await this.manageBoxMember(choice.box!);
      }
    }
  }

  private async managePartyMember(pokemon: PlayerPokemon): Promise<void> {
    const party = globalScene.getPlayerParty();
    const action = await choose<"summary" | "lead" | "item" | "deposit" | "back">(describe(pokemon), [
      { label: "Summary", value: "summary" },
      ...(party.indexOf(pokemon) > 0 ? [{ label: "Make lead", value: "lead" } as const] : []),
      { label: "Held item", value: "item" },
      ...(party.length > 1 ? [{ label: "Send to box", value: "deposit" } as const] : []),
      { label: "Back", value: "back" },
    ]);

    switch (action) {
      case "summary":
        return this.showSummary(pokemon);
      case "lead":
        party.splice(party.indexOf(pokemon), 1);
        party.unshift(pokemon);
        return;
      case "item":
        return this.manageHeldItem(pokemon);
      case "deposit":
        // Its item goes back to the bag so that it is never stranded in the box.
        unequipPokelockeHeldItem(this.session, pokemon.id);
        depositPokemon(this.session, pokemon);
    }
  }

  private async manageBoxMember(index: number): Promise<void> {
    const isPartyFull = globalScene.getPlayerParty().length >= PLAYER_PARTY_MAX_SIZE;
    const action = await choose<"withdraw" | "summary" | "back">("What should happen with this Pokemon?", [
      { label: isPartyFull ? "Swap into party" : "Add to party", value: "withdraw" },
      { label: "Summary", value: "summary" },
      { label: "Back", value: "back" },
    ]);
    if (action === "back") {
      return;
    }

    if (action === "summary") {
      const pokemon = await loadBoxPokemon(this.session, index);
      await this.showSummary(pokemon);
      pokemon.destroy();
      return;
    }

    if (isPartyFull) {
      const outgoing = await this.pickPartyMember("Who should go to the box?");
      if (!outgoing) {
        return;
      }
      unequipPokelockeHeldItem(this.session, outgoing.id);
      depositPokemon(this.session, outgoing);
    }
    await withdrawPokemon(this.session, index);
  }

  private pickPartyMember(
    prompt: string,
    filter: (pokemon: PlayerPokemon) => boolean = () => true,
  ): Promise<PlayerPokemon | null> {
    return choose<PlayerPokemon | null>(prompt, [
      ...globalScene
        .getPlayerParty()
        .filter(filter)
        .map(pokemon => ({ label: describe(pokemon), value: pokemon })),
      { label: "Back", value: null },
    ]);
  }

  private async showSummary(pokemon: PlayerPokemon): Promise<void> {
    this.closePanel();
    await new Promise<void>(resolve => {
      globalScene.ui.setMode(UiMode.SUMMARY, pokemon, SummaryUiMode.DEFAULT, 0, () => {
        globalScene.ui.setMode(UiMode.MESSAGE).then(resolve);
      });
    });
    this.showPanel();
  }

  // #endregion
  // #region Bag

  private async openBag(): Promise<void> {
    while (true) {
      const { bag } = this.session;
      if (bag.length === 0) {
        return say("The bag is empty.");
      }
      const itemId = await choose<string | null>("Your bag.", [
        ...bag.map(entry => ({
          label: `${getPokelockeItemLabel(entry.itemId)} x${entry.quantity}`,
          value: entry.itemId,
        })),
        { label: "Back", value: null },
      ]);
      const item = itemId ? getPokelockeItemDefinition(itemId) : null;
      if (!item) {
        return;
      }

      await say(`${item.label}: ${item.description}`);
      if (item.category === "heldItem") {
        const pokemon = await this.pickPartyMember(`Who should hold the ${item.label}?`);
        if (pokemon) {
          await this.equip(pokemon, item.id);
        }
      } else if (item.category === "medicine") {
        await useMedicineMenu("Use which medicine?", "Back");
      }
    }
  }

  private async manageHeldItem(pokemon: PlayerPokemon): Promise<void> {
    const held = getPokelockeHeldItemSlot(this.session, pokemon.id);
    const available = this.session.bag.filter(
      entry => getPokelockeItemDefinition(entry.itemId)?.category === "heldItem",
    );
    if (!held && available.length === 0) {
      return say("There are no held items in the bag.");
    }

    const choice = await choose<string | null>(
      held ? `Holding: ${getPokelockeItemLabel(held.itemId)}.` : "Holding nothing.",
      [
        ...available.map(entry => ({
          label: `${getPokelockeItemLabel(entry.itemId)} x${getPokelockeBagQuantity(this.session, entry.itemId)}`,
          value: entry.itemId,
        })),
        ...(held ? [{ label: "Take item", value: "take" }] : []),
        { label: "Back", value: null },
      ],
    );
    if (choice === "take") {
      unequipPokelockeHeldItem(this.session, pokemon.id);
      await say(`Took the ${getPokelockeItemLabel(held!.itemId)} from ${pokemon.getNameToRender()}.`);
    } else if (choice) {
      await this.equip(pokemon, choice);
    }
  }

  private async equip(pokemon: PlayerPokemon, itemId: string): Promise<void> {
    const result = equipPokelockeHeldItem(this.session, pokemon.id, itemId);
    if (result.success) {
      const swapped = result.returnedItemId
        ? ` The ${getPokelockeItemLabel(result.returnedItemId)} went back to the bag.`
        : "";
      await say(`${pokemon.getNameToRender()} is now holding the ${getPokelockeItemLabel(itemId)}.${swapped}`);
    }
  }

  // #endregion
  // #region Shops

  private async visitShops(): Promise<MenuResult> {
    const system = globalScene.gameData.pokelocke;
    const options: MenuOption<ShopAction | null>[] = [{ label: "Mart", value: "mart" }];
    if (hasTownUpgrade(system, "move-relearner")) {
      options.push({ label: "Move relearner", value: "relearner" });
    }
    if (hasTownUpgrade(system, "evolution-shop")) {
      options.push({ label: "Evolution shop", value: "evolution" });
    }
    if (hasTownUpgrade(system, "held-item-shop")) {
      options.push({ label: "Held items", value: "held" });
    }
    if (hasTownUpgrade(system, "tm-shop")) {
      options.push({ label: "TM shop", value: "tm" });
    }
    options.push({ label: "Back", value: null });

    switch (await choose("Which shop?", options)) {
      case "mart":
        await this.browse(getMartStock(this.session.badges));
        return "stay";
      case "held":
        await this.browse(getHeldItemStock(hasTownUpgrade(system, "advanced-stock")));
        return "stay";
      case "relearner":
        return this.relearnMove();
      case "tm":
        return this.buyTm();
      case "evolution":
        return this.buyEvolution();
      default:
        return "stay";
    }
  }

  private async browse(stock: readonly string[]): Promise<void> {
    while (true) {
      const itemId = await choose<string | null>("What would you like to buy?", [
        ...stock.map(id => ({
          label: `${getPokelockeItemLabel(id)} ${price(getPokelockeItemDefinition(id)!.price)}`,
          value: id,
        })),
        { label: "Back", value: null },
      ]);
      if (!itemId) {
        return;
      }

      const item = getPokelockeItemDefinition(itemId)!;
      const affordable = Math.floor(globalScene.money / item.price);
      if (affordable === 0) {
        await say(`You cannot afford the ${item.label}.`);
        continue;
      }
      const quantity = await choose(`${item.label}: ${item.description} How many?`, [
        ...[1, 5, 10].filter(count => count <= affordable).map(count => ({ label: `Buy ${count}`, value: count })),
        { label: "Back", value: 0 },
      ]);
      for (let i = 0; i < quantity; i++) {
        const result = buyPokelockeItem(this.session, globalScene.money, stock, itemId);
        if (result.success) {
          globalScene.money = result.newMoney;
        }
      }
      if (quantity > 0) {
        this.showPurchase();
      }
    }
  }

  private async relearnMove(): Promise<MenuResult> {
    if (!(await this.canAfford(RELEARN_PRICE))) {
      return "stay";
    }
    const pokemon = await this.pickPartyMember(
      `Relearning a move costs ${price(RELEARN_PRICE)}. Who should remember one?`,
      candidate => candidate.getLearnableLevelMoves().length > 0,
    );
    if (!pokemon) {
      return "stay";
    }
    const moveId = await choose("Which move?", [
      ...pokemon.getLearnableLevelMoves().map(id => ({ label: allMoves[id].name, value: id })),
      { label: "Back", value: 0 },
    ]);
    return moveId ? this.teach(pokemon, moveId, RELEARN_PRICE) : "stay";
  }

  private async buyTm(): Promise<MenuResult> {
    const offers = getTmsOnSale(this.session.generatedPlan.tmStock, this.session.badges);
    const offer = await choose("The stock changes after every gym.", [
      ...offers.map(tm => ({ label: `${allMoves[tm.moveId].name} ${price(tm.price)}`, value: tm })),
      { label: "Back", value: null },
    ]);
    if (!offer || !(await this.canAfford(offer.price))) {
      return "stay";
    }

    const canLearn = (pokemon: PlayerPokemon) =>
      pokemon.compatibleTms.includes(offer.moveId) && !pokemon.moveset.some(move => move.moveId === offer.moveId);
    if (!globalScene.getPlayerParty().some(canLearn)) {
      await say(`Nobody in your party can learn ${allMoves[offer.moveId].name}.`);
      return "stay";
    }
    const pokemon = await this.pickPartyMember(`Who should learn ${allMoves[offer.moveId].name}?`, canLearn);
    return pokemon ? this.teach(pokemon, offer.moveId, offer.price) : "stay";
  }

  private teach(pokemon: PlayerPokemon, moveId: number, cost: number): MenuResult {
    const index = globalScene.getPlayerParty().indexOf(pokemon);
    // The memory type only charges the player once the move has actually been learned.
    globalScene.phaseManager.unshiftNew("LearnMovePhase", index, moveId, LearnMoveType.MEMORY, cost);
    return "left";
  }

  private async buyEvolution(): Promise<MenuResult> {
    const getOptions = (pokemon: PlayerPokemon) =>
      (pokemonEvolutions[pokemon.species.speciesId] ?? []).filter(
        evolution => (evolution.evoItem as EvolutionItem) !== 0 && evolution.isValidItemEvolution(pokemon),
      );
    if (!globalScene.getPlayerParty().some(pokemon => getOptions(pokemon).length > 0)) {
      await say("Nobody in your party can evolve with an item right now.");
      return "stay";
    }
    if (!(await this.canAfford(EVOLUTION_PRICE))) {
      return "stay";
    }

    const pokemon = await this.pickPartyMember(
      `An evolution costs ${price(EVOLUTION_PRICE)}. Who should evolve?`,
      candidate => getOptions(candidate).length > 0,
    );
    if (!pokemon) {
      return "stay";
    }
    const evolution = await choose("Evolve into which Pokemon?", [
      ...getOptions(pokemon).map(option => ({ label: getPokemonSpecies(option.speciesId).getName(), value: option })),
      { label: "Back", value: null },
    ]);
    if (!evolution) {
      return "stay";
    }
    globalScene.money -= EVOLUTION_PRICE;
    this.showPurchase();
    // It has been paid for, so it cannot be cancelled.
    globalScene.phaseManager.unshiftNew("EvolutionPhase", pokemon, evolution, pokemon.level, false);
    return "left";
  }

  private async canAfford(cost: number): Promise<boolean> {
    if (globalScene.money >= cost) {
      return true;
    }
    await say(`That costs ${price(cost)}, which is more than you have.`);
    return false;
  }

  private showPurchase(): void {
    globalScene.updateMoneyText();
    globalScene.animateMoneyChanged(false);
    globalScene.playSound("se/buy");
    this.showPanel();
  }

  // #endregion
  // #region Info panel

  private showPanel(): void {
    this.closePanel();
    const { session } = this;
    const challenge = getNextChallenge(session);
    const lines = [
      `Town   ${price(globalScene.money)}`,
      `Badges: ${session.badges}/8   Level cap: ${session.currentLevelCap}`,
      `Next: ${challenge?.label ?? "???"}${challenge?.type === undefined ? "" : ` (${getTypeName(challenge.type)})`}`,
      `Party: ${globalScene.getPlayerParty().length}   Box: ${session.livingBox.length}   Lost: ${session.deathBox.length}`,
    ];
    if (session.badges >= 8) {
      lines.push(`Elite Four: ${session.generatedPlan.eliteFourTypes.map(getTypeName).join(", ")}`);
    }
    this.panel = new InfoPanel(lines, session.badges >= 8 ? 205 : 170);
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  // #endregion
}

function describe(pokemon: PlayerPokemon): string {
  return `${pokemon.getNameToRender()} Lv. ${pokemon.level}`;
}

function price(amount: number): string {
  return i18next.t("battleScene:moneyOwned", { formattedMoney: formatMoney(globalScene.moneyFormat, amount) });
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Nicknames are saved base64-encoded. */
function decodeNickname(nickname: string): string {
  try {
    return decodeURIComponent(escape(atob(nickname)));
  } catch {
    return nickname;
  }
}
