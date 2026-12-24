/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Passes messages between the two players of a room. Nothing is stored.
// The players can be connected to different instances, so the messages go through Redis (Upstash, by its REST API).

const MAX_LENGTH = 200_000;
const KEEP_ALIVE_MS = 20_000;

function getCode(request) {
  const code = new URL(request.url).searchParams.get("code") ?? "";
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

function callRedis(command, code, options) {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error("The Redis database for rooms is not connected.");
  }
  return fetch(`${url}/${command}/pokelocke-room-${code}`, {
    method: "POST",
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
  });
}

export async function POST(request) {
  const code = getCode(request);
  const body = await request.text();
  if (!code || !/^[A-Za-z0-9+/=]+$/.test(body) || body.length > MAX_LENGTH) {
    return new Response("Bad message", { status: 400 });
  }
  const { ok } = await callRedis("publish", code, { body });
  return new Response(null, { status: ok ? 204 : 502 });
}

export async function GET(request) {
  const code = getCode(request);
  if (!code) {
    return new Response("Bad code", { status: 400 });
  }
  const abort = new AbortController();
  const upstream = await callRedis("subscribe", code, {
    headers: { Accept: "text/event-stream" },
    signal: abort.signal,
  });
  if (!upstream.ok || !upstream.body) {
    return new Response("No connection", { status: 502 });
  }

  const encoder = new TextEncoder();
  let keepAlive;
  const stop = () => {
    clearInterval(keepAlive);
    abort.abort();
  };
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode("retry: 500\n\n"));
      keepAlive = setInterval(() => controller.enqueue(encoder.encode(": alive\n\n")), KEEP_ALIVE_MS);
      const decoder = new TextDecoder();
      let rest = "";
      try {
        for await (const chunk of upstream.body) {
          const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
          rest = lines.pop();
          for (const line of lines) {
            // "data: message,<channel>,<what was published>"
            const message = /^data: ?message,[^,]*,(.*)$/.exec(line.trimEnd());
            if (message) {
              controller.enqueue(encoder.encode(`data: ${message[1]}\n\n`));
            }
          }
        }
        controller.close();
      } catch {
        // Somebody left, or the database hung up. The page connects again by itself.
      } finally {
        stop();
      }
    },
    cancel: stop,
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
  });
}
