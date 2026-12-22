import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { UiMode } from "#enums/ui-mode";
import { getPokelockeDeathBoxMessage } from "#pokelocke/run/death-box";
import { buyBasicMartItem, getBasicMartItems, getBasicMartPurchaseMessage } from "#pokelocke/town/basic-mart";
import { getLevelToCapMessage, levelPartyToCap } from "#pokelocke/town/level-to-cap";
import { formatMoney } from "#utils/common";

export class PokelockeTownPhase extends Phase {
  public readonly phaseName = "PokelockeTownPhase";

  start(): void {
    super.start();

    globalScene.ui.showText("Town Prep", null, () => {
      globalScene.ui.setMode(UiMode.OPTION_SELECT, {
        options: [
          {
            label: "Heal party",
            handler: () => {
              globalScene.ui.setMode(UiMode.MESSAGE);
              globalScene.phaseManager.unshiftNew("PartyHealPhase", true);
              globalScene.phaseManager.unshiftNew("PokelockeTownPhase");
              this.end();
              return true;
            },
          },
          {
            label: "Level party to cap",
            handler: () => {
              const levelCap = globalScene.pokelocke?.currentLevelCap;

              if (!levelCap) {
                return false;
              }

              globalScene.ui.setMode(UiMode.MESSAGE);

              levelPartyToCap(globalScene.getPlayerParty(), levelCap, globalScene.pokelocke).then(result => {
                globalScene.phaseManager.unshiftNew("MessagePhase", getLevelToCapMessage(result, levelCap), null, true);
                globalScene.phaseManager.unshiftNew("PokelockeTownPhase");
                this.end();
              });

              return true;
            },
          },
          {
            label: "View death box",
            handler: () => {
              globalScene.ui.setMode(UiMode.MESSAGE);
              globalScene.phaseManager.unshiftNew(
                "MessagePhase",
                getPokelockeDeathBoxMessage(globalScene.pokelocke),
                null,
                true,
              );
              globalScene.phaseManager.unshiftNew("PokelockeTownPhase");
              this.end();
              return true;
            },
          },
          {
            label: "Basic mart",
            handler: () => {
              const inventory = globalScene.pokelocke?.generatedPlan.shopInventories.basicMart ?? [];
              const items = getBasicMartItems(inventory);

              globalScene.ui.showText("Basic Mart", null, () => {
                globalScene.ui.setMode(UiMode.OPTION_SELECT, {
                  options: [
                    ...items.map(item => ({
                      label: `${item.label} - ${formatMoney(globalScene.moneyFormat, item.price)}`,
                      handler: () => {
                        const session = globalScene.pokelocke;
                        if (!session) {
                          return false;
                        }

                        const result = buyBasicMartItem({ money: globalScene.money, session }, inventory, item.id);

                        if (result.success) {
                          globalScene.money = result.newMoney;
                          globalScene.updateMoneyText();
                          globalScene.animateMoneyChanged(false);
                          globalScene.playSound("se/buy");
                        } else {
                          globalScene.ui.playError();
                        }

                        globalScene.ui.setMode(UiMode.MESSAGE);
                        globalScene.phaseManager.unshiftNew(
                          "MessagePhase",
                          getBasicMartPurchaseMessage(result),
                          null,
                          true,
                        );
                        globalScene.phaseManager.unshiftNew("PokelockeTownPhase");
                        this.end();
                        return true;
                      },
                    })),
                    {
                      label: "Leave",
                      handler: () => {
                        globalScene.ui.setMode(UiMode.MESSAGE);
                        globalScene.phaseManager.unshiftNew("PokelockeTownPhase");
                        this.end();
                        return true;
                      },
                    },
                  ],
                  noCancel: true,
                });
              });

              return true;
            },
          },
          {
            label: "Continue",
            handler: () => {
              globalScene.ui.setMode(UiMode.MESSAGE);
              this.end();
              return true;
            },
          },
        ],
        noCancel: true,
      });
    });
  }
}
