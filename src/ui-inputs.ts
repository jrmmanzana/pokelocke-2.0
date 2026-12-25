import { globalScene } from "#app/global-scene";
import type { InputsController } from "#app/inputs-controller";
import { isDev } from "#constants/app-constants";
import { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { clickMenuCog, requestMenu } from "#pokelocke/ui/menu-cog";
import { Setting, SettingKeys, settingIndex } from "#system/settings";
import type { MessageUiHandler } from "#ui/message-ui-handler";
import { PokedexPageUiHandler } from "#ui/pokedex-page-ui-handler";
import { PokedexUiHandler } from "#ui/pokedex-ui-handler";
import { RunInfoUiHandler } from "#ui/run-info-ui-handler";
import { SettingsAudioUiHandler } from "#ui/settings-audio-ui-handler";
import { SettingsDisplayUiHandler } from "#ui/settings-display-ui-handler";
import { SettingsGamepadUiHandler } from "#ui/settings-gamepad-ui-handler";
import { SettingsKeyboardUiHandler } from "#ui/settings-keyboard-ui-handler";
import { SettingsUiHandler } from "#ui/settings-ui-handler";
import { StarterSelectUiHandler } from "#ui/starter-select-ui-handler";
import type { UiHandler } from "#ui/ui-handler";
import { WheelSteps } from "#ui/utils/wheel-steps";
import Phaser from "phaser";

type ActionKeys = Record<Button, () => void>;

/** How far the mouse has to move, in 320x180 screen coordinates, before a press becomes a drag. */
const DRAG_THRESHOLD = 4;
const PIXELS_PER_LINE = 33;

export class UiInputs {
  private events: Phaser.Events.EventEmitter;
  private inputsController: InputsController;

  constructor(inputsController: InputsController) {
    this.inputsController = inputsController;
    this.init();
  }

  init(): void {
    this.events = this.inputsController.events;
    this.listenInputs();
    this.listenPointer();
  }

  detectInputMethod(evt): void {
    if (evt.controller_type === "keyboard") {
      //if the touch property is present and defined, then this is a simulated keyboard event from the touch screen
      if (Object.hasOwn(evt, "isTouch") && evt.isTouch) {
        globalScene.inputMethod = "touch";
      } else {
        globalScene.inputMethod = "keyboard";
      }
    } else if (evt.controller_type === "gamepad") {
      globalScene.inputMethod = "gamepad";
    }
  }

  listenInputs(): void {
    this.events.on(
      "input_down",
      event => {
        this.detectInputMethod(event);

        const actions = this.getActionsKeyDown();
        if (!Object.hasOwn(actions, event.button)) {
          return;
        }
        actions[event.button]();
      },
      this,
    );

    this.events.on(
      "input_up",
      event => {
        const actions = this.getActionsKeyUp();
        if (!Object.hasOwn(actions, event.button)) {
          return;
        }
        actions[event.button]();
      },
      this,
    );
  }

  /**
   * Pointing moves the cursor, a left click confirms, a right click goes back, and the wheel scrolls the list or moves the cursor.
   * Where something can be dragged, a click only counts once the button is released without having moved.
   */
  private listenPointer(): void {
    const { input } = globalScene;
    input.mouse?.disableContextMenu();
    const wheel = new WheelSteps();
    let dragged: { handler: UiHandler; x: number; y: number; hasMoved: boolean } | null = null;
    const getPosition = (pointer: Phaser.Input.Pointer) => {
      const { scale } = globalScene.uiContainer;
      return { x: pointer.x / scale, y: pointer.y / scale };
    };
    input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (pointer.rightButtonDown()) {
        dragged?.handler.endDrag();
        const wasDragging = dragged?.hasMoved;
        dragged = null;
        if (!wasDragging) {
          this.buttonAb(Button.CANCEL);
        }
        return;
      }
      const { x, y } = getPosition(pointer);
      if (clickMenuCog(x, y)) {
        return;
      }
      if (globalScene.ui.startDrag(x, y)) {
        dragged = { handler: globalScene.ui.getHandler(), x, y, hasMoved: false };
        return;
      }
      globalScene.ui.processClick(x, y);
    });
    input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      const { x, y } = getPosition(pointer);
      if (dragged) {
        dragged.hasMoved ||= Math.hypot(x - dragged.x, y - dragged.y) >= DRAG_THRESHOLD;
        if (dragged.hasMoved) {
          dragged.handler.drag(x, y);
        }
        return;
      }
      // Fingers do not point before they tap
      if (!pointer.wasTouch) {
        globalScene.ui.processHover(x, y);
      }
    });
    input.on(Phaser.Input.Events.POINTER_UP, (pointer: Phaser.Input.Pointer) => {
      if (!dragged || pointer.rightButtonReleased()) {
        return;
      }
      const { handler, x, y, hasMoved } = dragged;
      dragged = null;
      handler.endDrag(hasMoved ? getPosition(pointer) : undefined);
      if (!hasMoved) {
        globalScene.ui.processClick(x, y);
      }
    });
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, () => {
      dragged?.handler.endDrag();
      dragged = null;
    });
    input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (pointer: Phaser.Input.Pointer, _over: unknown, _deltaX: number, deltaY: number) => {
        if (deltaY === 0) {
          return;
        }
        // Some browsers count in lines instead of pixels
        const isInLines = (pointer.event as unknown as WheelEvent | undefined)?.deltaMode === 1;
        const { x, y } = getPosition(pointer);
        const stepSize = globalScene.ui.getHandler().wheelStep;
        const steps = wheel.add(isInLines ? deltaY * PIXELS_PER_LINE : deltaY, stepSize, performance.now());
        if (steps !== 0 && !globalScene.ui.processWheel(x, y, steps)) {
          for (let i = 0; i < Math.abs(steps); i++) {
            this.buttonDirection(steps > 0 ? Button.DOWN : Button.UP);
          }
        }
      },
    );
  }

  doVibration(inputSuccess: boolean, vibrationLength: number): void {
    if (inputSuccess && globalScene.enableVibration && typeof navigator.vibrate !== "undefined") {
      navigator.vibrate(vibrationLength);
    }
  }

  getActionsKeyDown(): ActionKeys {
    const actions: ActionKeys = {
      [Button.UP]: () => this.buttonDirection(Button.UP),
      [Button.DOWN]: () => this.buttonDirection(Button.DOWN),
      [Button.LEFT]: () => this.buttonDirection(Button.LEFT),
      [Button.RIGHT]: () => this.buttonDirection(Button.RIGHT),
      [Button.SUBMIT]: () => this.buttonTouch(),
      [Button.ACTION]: () => this.buttonAb(Button.ACTION),
      [Button.CANCEL]: () => this.buttonAb(Button.CANCEL),
      [Button.MENU]: () => this.buttonMenu(),
      [Button.STATS]: () => this.buttonGoToFilter(Button.STATS),
      [Button.CYCLE_SHINY]: () => this.buttonCycleOption(Button.CYCLE_SHINY),
      [Button.CYCLE_FORM]: () => this.buttonCycleOption(Button.CYCLE_FORM),
      [Button.CYCLE_GENDER]: () => this.buttonCycleOption(Button.CYCLE_GENDER),
      [Button.CYCLE_ABILITY]: () => this.buttonCycleOption(Button.CYCLE_ABILITY),
      [Button.CYCLE_NATURE]: () => this.buttonCycleOption(Button.CYCLE_NATURE),
      [Button.CYCLE_TERA]: () => this.buttonCycleOption(Button.CYCLE_TERA),
      [Button.SPEED_UP]: () => this.buttonSpeedChange(),
      [Button.SLOW_DOWN]: () => this.buttonSpeedChange(false),
      [Button.DEV_CUSTOM]: () => {
        if (isDev) {
          import("./dev-function").then(m => m.customDevFunction());
        }
      },
    };
    return actions;
  }

  getActionsKeyUp(): ActionKeys {
    const actions: ActionKeys = {
      [Button.UP]: () => {},
      [Button.DOWN]: () => {},
      [Button.LEFT]: () => {},
      [Button.RIGHT]: () => {},
      [Button.SUBMIT]: () => {},
      [Button.ACTION]: () => {},
      [Button.CANCEL]: () => {},
      [Button.MENU]: () => {},
      [Button.STATS]: () => this.buttonStats(false),
      [Button.CYCLE_SHINY]: () => {},
      [Button.CYCLE_FORM]: () => {},
      [Button.CYCLE_GENDER]: () => {},
      [Button.CYCLE_ABILITY]: () => {},
      [Button.CYCLE_NATURE]: () => {},
      [Button.CYCLE_TERA]: () => this.buttonInfo(false),
      [Button.SPEED_UP]: () => {},
      [Button.SLOW_DOWN]: () => {},
      [Button.DEV_CUSTOM]: () => {},
    };
    return actions;
  }

  buttonDirection(direction: Button): void {
    const inputSuccess = globalScene.ui.processInput(direction);
    const vibrationLength = 5;
    this.doVibration(inputSuccess, vibrationLength);
  }

  buttonAb(button: Button): void {
    globalScene.ui.processInput(button);
  }

  buttonTouch(): void {
    globalScene.ui.processInput(Button.SUBMIT) || globalScene.ui.processInput(Button.ACTION);
  }

  buttonStats(pressed = true): void {
    // allow access to Button.STATS as a toggle for other elements
    for (const t of globalScene.getInfoToggles(true)) {
      t.toggleInfo(pressed);
    }
    // handle normal pokemon battle ui
    for (const p of globalScene.getField().filter(p => p?.isActive(true))) {
      p.toggleStats(pressed);
    }
  }

  buttonGoToFilter(button: Button): void {
    const whitelist = [StarterSelectUiHandler, PokedexUiHandler, PokedexPageUiHandler];
    const uiHandler = globalScene.ui?.getHandler();
    if (whitelist.some(handler => uiHandler instanceof handler)) {
      globalScene.ui.processInput(button);
    } else {
      this.buttonStats(true);
    }
  }

  buttonInfo(pressed = true): void {
    if (globalScene.showMovesetFlyout) {
      for (const p of globalScene.getEnemyField().filter(p => p?.isActive(true))) {
        p.toggleFlyout(pressed);
      }
    }

    if (globalScene.showArenaFlyout) {
      globalScene.ui.processInfoButton(pressed);
    }
  }

  buttonMenu(): void {
    if (globalScene.pokelocke && globalScene.ui?.getMode() !== UiMode.MENU) {
      requestMenu();
    } else {
      this.openMenu();
    }
  }

  /**
   * Open the menu, or whatever else the button does here.
   * @returns Whether that was possible
   */
  openMenu(): boolean {
    if (globalScene.disableMenu) {
      return false;
    }
    switch (globalScene.ui?.getMode()) {
      // biome-ignore lint/suspicious/noFallthroughSwitchClause: falls through to show menu overlay
      case UiMode.MESSAGE: {
        const messageHandler = globalScene.ui.getHandler<MessageUiHandler>();
        const isWaitingForFriend = !!getPvpHost()?.isWaiting;
        if (!isWaitingForFriend && (!messageHandler.pendingPrompt || messageHandler.isTextAnimationInProgress())) {
          return false;
        }
      }
      case UiMode.TITLE:
      case UiMode.COMMAND:
      case UiMode.FIGHT:
      case UiMode.BALL:
      case UiMode.TARGET_SELECT:
      case UiMode.MODIFIER_SELECT:
      case UiMode.MYSTERY_ENCOUNTER:
      case UiMode.POKELOCKE_SCREEN:
        globalScene.ui.setOverlayMode(UiMode.MENU);
        break;
      case UiMode.STARTER_SELECT:
      case UiMode.POKEDEX_PAGE:
        this.buttonTouch();
        break;
      case UiMode.MENU:
        // There is nothing to go back to if the menu was opened over a message.
        void globalScene.ui
          .revertMode()
          .then(hasReverted => (hasReverted ? undefined : globalScene.ui.setMode(UiMode.MESSAGE)));
        globalScene.playSound("ui/select");
        break;
      default:
        return false;
    }
    return true;
  }

  buttonCycleOption(button: Button): void {
    const whitelist = [
      StarterSelectUiHandler,
      PokedexUiHandler,
      PokedexPageUiHandler,
      SettingsUiHandler,
      RunInfoUiHandler,
      SettingsDisplayUiHandler,
      SettingsAudioUiHandler,
      SettingsGamepadUiHandler,
      SettingsKeyboardUiHandler,
    ];
    const uiHandler = globalScene.ui?.getHandler();
    if (whitelist.some(handler => uiHandler instanceof handler)) {
      globalScene.ui.processInput(button);
    } else if (button === Button.CYCLE_TERA) {
      this.buttonInfo(true);
    }
  }

  buttonSpeedChange(up = true): void {
    const settingGameSpeed = settingIndex(SettingKeys.Game_Speed);
    const settingOptions = Setting[settingGameSpeed].options;
    let currentSetting = settingOptions.findIndex(item => item.value === globalScene.gameSpeed.toString());
    // if current setting is -1, then the current game speed is not a valid option, so default to index 5 (3x)
    if (currentSetting === -1) {
      currentSetting = 5;
    }
    let direction: number;
    if (up && globalScene.gameSpeed < 5) {
      direction = 1;
    } else if (!up && globalScene.gameSpeed > 1) {
      direction = -1;
    } else {
      return;
    }
    globalScene.gameData.saveSetting(
      SettingKeys.Game_Speed,
      Phaser.Math.Clamp(currentSetting + direction, 0, settingOptions.length - 1),
    );
    if (globalScene.ui?.getMode() === UiMode.SETTINGS) {
      (globalScene.ui.getHandler() as SettingsUiHandler).show([]);
    }
  }
}
