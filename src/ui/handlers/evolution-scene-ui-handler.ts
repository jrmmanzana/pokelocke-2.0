import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { MessageUiHandler } from "#ui/message-ui-handler";
import { addTextObject } from "#ui/text";
import { findHotspot } from "#ui/utils/hotspots";

const STOP_BUTTON = { x: 246, y: 4, width: 70, height: 15 };

export class EvolutionSceneUiHandler extends MessageUiHandler {
  public evolutionContainer: Phaser.GameObjects.Container;
  public messageBg: Phaser.GameObjects.Image;
  public messageContainer: Phaser.GameObjects.Container;
  public canCancel: boolean;
  public cancelled: boolean;
  private stopButton: Phaser.GameObjects.Container | null = null;

  constructor() {
    super(UiMode.EVOLUTION_SCENE);
  }

  setup() {
    this.canCancel = false;
    this.cancelled = false;

    const ui = this.getUi();

    this.evolutionContainer = globalScene.add.container(0, -globalScene.scaledCanvas.height);

    const messageBg = globalScene.add.sprite(0, 0, "bg", globalScene.windowType).setOrigin(0, 1).setVisible(false);

    this.messageBg = messageBg;

    this.messageContainer = globalScene.add.container(12, -39).setVisible(false);

    const message = addTextObject(0, 0, "", TextStyle.MESSAGE, {
      maxLines: 2,
      wordWrap: {
        width: 1780,
      },
    });
    this.messageContainer.add(message);

    ui.add([this.evolutionContainer, this.messageBg, this.messageContainer]);

    this.message = message;

    this.initPromptSprite(this.messageContainer);
  }

  show(_args: any[]): boolean {
    super.show(_args);

    globalScene.ui.bringToTop(this.evolutionContainer);
    globalScene.ui.bringToTop(this.messageBg.setVisible(true));
    globalScene.ui.bringToTop(this.messageContainer.setVisible(true));

    return true;
  }

  /** The button that stops an evolution with the mouse. */
  showStopButton(visible: boolean): void {
    this.stopButton?.destroy();
    this.stopButton = null;
    if (visible) {
      const { x, y, width, height } = STOP_BUTTON;
      const background = globalScene.add
        .rectangle(0, 0, width, height, 0x404868)
        .setOrigin(0)
        .setStrokeStyle(1, 0xf8f8f8);
      const label = addTextObject(width / 2, height / 2, "Stop evolving", TextStyle.WINDOW, { fontSize: "54px" });
      this.stopButton = globalScene.add.container(x, y - globalScene.scaledCanvas.height, [
        background,
        label.setOrigin(0.5),
      ]);
      this.getUi().add(this.stopButton);
    }
  }

  /** Only the button stops an evolution; a click anywhere else merely continues. */
  override processClick(x: number, y: number): boolean {
    const isOnButton = this.stopButton !== null && findHotspot([STOP_BUTTON], x, y) !== null;
    if (isOnButton) {
      this.showStopButton(false);
    }
    return this.processInput(isOnButton ? Button.CANCEL : Button.ACTION);
  }

  processInput(button: Button): boolean {
    if (this.canCancel && !this.cancelled && button === Button.CANCEL) {
      this.cancelled = true;
      return true;
    }

    const ui = this.getUi();
    if (this.awaitingActionInput && (button === Button.CANCEL || button === Button.ACTION) && this.onActionInput) {
      ui.playSelect();
      const originalOnActionInput = this.onActionInput;
      this.onActionInput = null;
      originalOnActionInput();
      return true;
    }

    return false;
  }

  setCursor(_cursor: number): boolean {
    return false;
  }

  clear() {
    this.showStopButton(false);
    this.clearText();
    this.canCancel = false;
    this.cancelled = false;
    this.evolutionContainer.removeAll(true);
    this.messageContainer.setVisible(false);
    this.messageBg.setVisible(false);
  }
}
