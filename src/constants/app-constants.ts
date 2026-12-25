/**
 * `true` if running in "development" mode which happens when:
 * - The build mode is "development" (`pnpm build:dev` which runs `vite build --mode development`) or
 * - The Vite server is started via `pnpm start:dev` (which runs `vite --mode development`)
 */
export const isDev = import.meta.env.MODE === "development";

/**
 * `true` if running in "beta" mode which happens when:
 * - The build mode is "beta" (`pnpm build:beta` which runs `vite build --mode beta`) or
 * - The Vite server is started via `pnpm start:beta` (which runs `vite --mode beta`)
 */
export const isBeta = import.meta.env.MODE === "beta";

/** `true` if running via "app" mode (`pnpm build:app` which runs `vite build --mode app`) */
export const isApp = import.meta.env.MODE === "app";

/** `true` if running automated tests via Vitest. */
export const IS_TEST = import.meta.env.MODE === "test";

export const bypassLogin = import.meta.env.VITE_BYPASS_LOGIN === "1";

/**
 * The most frames per second. Fast screens would draw the same picture two to four times as often as anybody can tell,
 * which only makes laptops hot. Frames are skipped evenly: 120 Hz becomes 60, 144 Hz becomes 72, and 60 to 100 Hz stay
 * as they are. The limit is that high so that a frame that comes a little early is not skipped by mistake.
 */
export const FRAME_LIMIT = 109;
