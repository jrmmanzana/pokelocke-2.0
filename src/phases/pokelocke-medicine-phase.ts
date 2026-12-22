import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { getPokelockeItemLabel } from "#pokelocke/items/item-catalog";
import { applyMedicine, canUseMedicine, getMedicineEntries } from "#pokelocke/items/medicine";
import { choose, say } from "#pokelocke/ui/menu";

/** Lets the player use medicine from the bag between two battles. */
export class PokelockeMedicinePhase extends Phase {
  public readonly phaseName = "PokelockeMedicinePhase";

  public override start(): void {
    super.start();
    void this.run();
  }

  private async run(): Promise<void> {
    await useMedicineMenu("Use medicine before the next battle?", "Fight on");
    this.end();
  }
}

/** Keep offering medicine until the player is done or nothing in the bag would help. */
export async function useMedicineMenu(prompt: string, doneLabel: string): Promise<void> {
  const session = globalScene.pokelocke;
  if (!session) {
    return;
  }

  while (true) {
    const party = globalScene.getPlayerParty();
    const entries = getMedicineEntries(session).filter(({ itemId }) => party.some(p => canUseMedicine(itemId, p)));
    if (entries.length === 0) {
      return;
    }

    const itemId = await choose<string | null>(prompt, [
      ...entries.map(entry => ({
        label: `${getPokelockeItemLabel(entry.itemId)} x${entry.quantity}`,
        value: entry.itemId,
      })),
      { label: doneLabel, value: null },
    ]);
    if (!itemId) {
      return;
    }

    const pokemon = await choose(`Use the ${getPokelockeItemLabel(itemId)} on which Pokemon?`, [
      ...party
        .filter(candidate => canUseMedicine(itemId, candidate))
        .map(candidate => ({
          label: `${candidate.getNameToRender()} ${candidate.hp}/${candidate.getMaxHp()}`,
          value: candidate,
        })),
      { label: "Back", value: null },
    ]);
    if (pokemon && applyMedicine(session, itemId, pokemon)) {
      globalScene.playSound("se/restore");
      await pokemon.updateInfo(true);
      await say(`${pokemon.getNameToRender()} feels better.`);
    }
  }
}
