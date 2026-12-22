import { globalScene } from "#app/global-scene";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { version } from "#package.json";
import { OptionSelectUiHandler } from "#ui/option-select-ui-handler";
import { addTextObject } from "#ui/text";
import { fixedInt, randItem } from "#utils/common";

/** Shown at random next to the logo. */
const SPLASHES: readonly string[] = [
  "One catch per route!",
  "No second chances!",
  "Nickname everyone!",
  "Mind the level cap!",
  "Never forget the fallen!",
  "Watch out for crits!",
  "Dupes clause applies!",
  "Eight badges to go!",
];

export class TitleUiHandler extends OptionSelectUiHandler {
  private titleContainer: Phaser.GameObjects.Container;
  private splashText: Phaser.GameObjects.Text;
  private versionText: Phaser.GameObjects.Text;

  constructor(mode: UiMode = UiMode.TITLE) {
    super(mode);
  }

  setup() {
    super.setup();

    const { width, height } = globalScene.scaledCanvas;
    this.titleContainer = globalScene.add.container(0, -height).setName("title").setAlpha(0);
    this.getUi().add(this.titleContainer);

    const backdrop = globalScene.add.image(0, 0, "pokelocke_town").setOrigin(0);
    const logo = globalScene.add.image(width / 2, 12, "pokelocke_logo").setOrigin(0.5, 0);
    this.splashText = addTextObject(width / 2, logo.y + logo.displayHeight + 9, "", TextStyle.MONEY, {
      fontSize: "66px",
    })
      .setOrigin(0.5)
      .setStroke("#20243c", 20);
    this.versionText = addTextObject(4, height - 11, "", TextStyle.MESSAGE, { fontSize: "48px" }).setStroke(
      "#20243c",
      20,
    );

    globalScene.tweens.add({
      targets: this.splashText,
      duration: fixedInt(350),
      scale: "*=1.1",
      loop: -1,
      yoyo: true,
    });

    this.titleContainer.add([backdrop, logo, this.splashText, this.versionText]);
  }

  show(args: any[]): boolean {
    if (!super.show(args)) {
      return false;
    }

    this.splashText.setText(randItem([...SPLASHES]));
    this.versionText.setText(`v${version}`);

    const now = new Date();
    if (now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 15)) {
      this.getSnow();
    }

    this.fadeTitle(true);
    return true;
  }

  clear(): void {
    super.clear();
    this.fadeTitle(false);
  }

  private fadeTitle(visible: boolean): void {
    globalScene.tweens.add({
      targets: [this.titleContainer, this.getUi().getMessageHandler().bg],
      duration: fixedInt(325),
      alpha: (target: any) => ((target === this.titleContainer) === visible ? 1 : 0),
      ease: "Sine.easeInOut",
    });
  }

  private snow: Phaser.GameObjects.TileSprite;

  /** Adds a snow effect on the title screen during the winter season. */
  private getSnow(): void {
    const width = globalScene.scaledCanvas.width;
    const height = globalScene.scaledCanvas.height;
    this.snow?.destroy(); // Ensures no duplicate snow layers
    this.snow = globalScene.add.tileSprite(width, height, width, height, "snow");
    this.snow.setOrigin(1, 1);

    globalScene.tweens.add({
      targets: this.snow,
      tilePositionX: { from: 0, to: -512 },
      tilePositionY: { from: 0, to: -512 },
      duration: 100000,
      repeat: -1,
      yoyo: false,
      ease: "Linear",
      onUpdate: () => {
        if (this.snow) {
          this.snow.tilePositionX -= 0.5;
          this.snow.tilePositionY -= 0.5;
        }
      },
    });
    this.titleContainer.addAt(this.snow, 1);
  }
}
