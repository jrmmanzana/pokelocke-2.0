/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ServerResponse } from "node:http";
import type { Plugin as VitePlugin } from "vite";

/** Does what `api/room.js` does on the website, for players who use the same development server. */
export function pvpRooms(): VitePlugin {
  const rooms = new Map<string, Set<ServerResponse>>();
  return {
    name: "pokelocke-pvp-rooms",
    apply: "serve",
    configureServer({ middlewares }) {
      middlewares.use("/api/room", (request, response) => {
        const code = new URL(request.url ?? "", "http://localhost").searchParams.get("code") ?? "";
        const room = rooms.get(code) ?? new Set();
        if (request.method === "POST") {
          let body = "";
          request.on("data", chunk => (body += chunk));
          request.on("end", () => {
            for (const member of room) {
              member.write(`data: ${body}\n\n`);
            }
            response.writeHead(204).end();
          });
          return;
        }
        response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
        response.write("retry: 500\n\n");
        rooms.set(code, room.add(response));
        request.on("close", () => {
          room.delete(response);
          if (room.size === 0) {
            rooms.delete(code);
          }
        });
      });
    },
  };
}
