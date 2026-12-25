/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { UiMode } from "#enums/ui-mode";
import {
  changeMoves,
  createRosterViews,
  createRunView,
  finishJob,
  getReason,
  getSeconds,
  isLegalWork,
  isMainPlayerBusy,
  type OpenJob,
  openDueJob,
} from "#pokelocke/pvp/boss-jobs";
import type { BossWork, GuestMessage, HostMessage } from "#pokelocke/pvp/protocol";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** The last choice may take this long to arrive once time is up. */
const GRACE_MS = 3000;

/** The main player's side of what the friend does between battles: it hands out the jobs, and watches the time. */
export class JobDesk {
  private open: OpenJob | null = null;
  private runId = "";
  /** When time is up, once the main player is done. */
  private deadline: number | null = null;
  private lastRun = "";
  private lastRosters = "";

  constructor(
    private readonly send: (message: HostMessage) => void,
    private readonly isGuestHere: () => boolean,
  ) {}

  /** Tell the friend everything again. */
  public resend(): void {
    this.lastRun = "";
    this.lastRosters = "";
    if (this.open) {
      const { job, work } = this.open;
      this.send({ t: "job", job, work });
      if (this.deadline !== null) {
        this.sendClock();
      }
    }
  }

  private sendClock(): void {
    const { open, deadline } = this;
    const session = globalScene.pokelocke;
    if (open && deadline !== null && session) {
      this.send({ t: "clock", id: open.job.id, seconds: getSecondsLeft(deadline), reason: getReason(session, open) });
    }
  }

  public tick(): void {
    const session = globalScene.pokelocke;
    if (this.open && session?.runId !== this.runId) {
      // That run is over.
      this.send({ t: "taken", id: this.open.job.id });
      this.open = null;
      this.deadline = null;
    }
    if (!session) {
      return;
    }

    const run = createRunView(session);
    const json = JSON.stringify(run);
    if (json !== this.lastRun) {
      this.lastRun = json;
      this.send({ t: "run", run });
    }

    this.sendRosters(session);

    if (!this.open) {
      this.open = openDueJob(session);
      this.runId = session.runId;
      if (this.open) {
        const { job, work } = this.open;
        this.send({ t: "job", job, work });
      }
    } else if (this.deadline === null) {
      if (!isMainPlayerBusy(session, this.open)) {
        this.startClock(this.open);
      }
    } else if (Date.now() > this.deadline + GRACE_MS) {
      this.finish();
    }
  }

  private sendRosters(session: PokelockeSessionData): void {
    const rosters = createRosterViews(session);
    const json = JSON.stringify(rosters);
    if (json !== this.lastRosters) {
      this.lastRosters = json;
      this.send({ t: "rosters", rosters });
    }
  }

  public changeMoves({ team, speciesId, moves }: Extract<GuestMessage, { t: "moves" }>): void {
    const session = globalScene.pokelocke;
    if (!session) {
      return;
    }
    const { open } = this;
    // The preparation of a team includes its moves.
    if (!(open?.job.kind === "prep" && open.job.team === team)) {
      changeMoves(session, team, speciesId, moves);
    }
    // Even if nothing has changed, so that the friend knows
    this.lastRosters = "";
    this.sendRosters(session);
  }

  private startClock(open: OpenJob): void {
    this.deadline = Date.now() + getSeconds(open) * 1000;
    this.sendClock();
  }

  public receive(id: string, work: BossWork, isDone: boolean): void {
    const { open } = this;
    if (open?.job.id !== id) {
      this.send({ t: "taken", id });
    } else if (isLegalWork(open.job, work)) {
      open.work = work;
      if (isDone) {
        this.finish();
      }
    }
  }

  /** Whatever the friend has got to counts. */
  private finish(): void {
    const { open } = this;
    this.open = null;
    this.deadline = null;
    if (open && globalScene.pokelocke) {
      finishJob(globalScene.pokelocke, open);
      this.send({ t: "taken", id: open.job.id });
    }
  }

  /** Before a battle begins, the friend has to be done. */
  public async waitUntilDone(): Promise<void> {
    if (this.open && this.deadline === null) {
      this.startClock(this.open);
    }
    const { ui } = globalScene;
    let shown = "";
    while (this.open) {
      if (!this.isGuestHere()) {
        this.finish();
        break;
      }
      const text = `Your friend is getting ready... ${getSecondsLeft(this.deadline ?? Date.now())}`;
      if (text !== shown) {
        if (!shown) {
          await ui.setMode(UiMode.MESSAGE);
        }
        shown = text;
        ui.showText(text, 0);
      }
      await new Promise(resolve => window.setTimeout(resolve, 100));
      this.tick();
    }
    if (shown) {
      ui.clearText();
    }
  }
}

function getSecondsLeft(deadline: number): number {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}
