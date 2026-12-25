/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { deleteCopy, downloadCopy, getInstalledCopy, getMissingPacks } from "#pokelocke/offline/offline-copy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PACKS = ["a", "b", "c"].map(name => ({ name: `${name}.pack`, size: 3 }));

/** As much of the browser's cache as the download needs. */
class FakeCache {
  private readonly entries = new Map<string, Response>();

  async match(path: string): Promise<Response | undefined> {
    return this.entries.get(path)?.clone();
  }

  async put(path: string, response: Response): Promise<void> {
    this.entries.set(path, response);
  }

  async keys(): Promise<{ url: string }[]> {
    return [...this.entries.keys()].map(path => ({ url: `https://pokelocke.test${path}` }));
  }

  async delete({ url }: { url: string }): Promise<boolean> {
    return this.entries.delete(new URL(url).pathname);
  }

  get paths(): string[] {
    return [...this.entries.keys()].sort();
  }
}

describe("Pokelocke offline copy", () => {
  let cache: FakeCache;
  let requests: string[];
  let broken: string | null;

  beforeEach(() => {
    cache = new FakeCache();
    requests = [];
    broken = null;
    vi.stubGlobal("caches", {
      open: async () => cache,
      delete: async () => {
        cache = new FakeCache();
        return true;
      },
    });
    vi.stubGlobal("fetch", async (path: string) => {
      requests.push(path);
      return new Response(path.endsWith(`/${broken}`) ? "x" : "abc");
    });
    const active = { postMessage: (_: string, [port]: MessagePort[]) => port.postMessage("done") };
    vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve({ active }) } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const download = (version: string, packs = PACKS, onProgress = (_: number) => {}) =>
    downloadCopy({ version, packs }, onProgress, new AbortController().signal);

  it("should download everything and report the progress", async () => {
    const progress: number[] = [];
    await download("1", PACKS, bytes => progress.push(bytes));

    expect(progress).toEqual([3, 6, 9]);
    expect((await getInstalledCopy())?.version).toBe("1");
    expect(await getMissingPacks({ version: "1", packs: PACKS })).toEqual([]);
  });

  it("should only download what is new in an update, and drop what is old", async () => {
    await download("1");
    requests = [];
    await download("2", [...PACKS.slice(1), { name: "d.pack", size: 3 }]);

    expect(requests).toEqual(["/offline/d.pack"]);
    expect(cache.paths).toEqual(["/offline/b.pack", "/offline/c.pack", "/offline/d.pack", "/offline/index.json"]);
    expect((await getInstalledCopy())?.version).toBe("2");
  });

  it("should keep the old copy when an update fails, and go on from there later", async () => {
    await download("1");
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    broken = "e.pack";
    const update = ["d", "e"].map(name => ({ name: `${name}.pack`, size: 3 }));
    const result = expect(download("2", update)).rejects.toThrow("1 bytes instead of 3");
    await vi.runAllTimersAsync();
    await result;
    vi.useRealTimers();

    expect((await getInstalledCopy())?.version).toBe("1");
    expect(await getMissingPacks({ version: "1", packs: PACKS })).toEqual([]);
    expect(await getMissingPacks({ version: "2", packs: update })).toEqual([update[1]]);
  });

  it("should not switch over when the player stops the download", async () => {
    const stop = new AbortController();
    const result = downloadCopy({ version: "1", packs: PACKS }, () => stop.abort(), stop.signal);

    await expect(result).rejects.toThrow();
    expect(await getInstalledCopy()).toBeNull();
  });

  it("should delete the copy", async () => {
    await download("1");
    await deleteCopy();

    expect(await getInstalledCopy()).toBeNull();
    expect(cache.paths).toEqual([]);
  });
});
