/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PvpMessage } from "#pokelocke/pvp/protocol";

/** Without letters and digits that look alike. */
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
/** Messages that follow each other this quickly travel together. */
const BATCH_MS = 120;
const RETRY_MS = 1500;

/** The friend is there, or they are not, or this player has no connection and cannot know. */
export type Connection = "here" | "away" | "offline";

export function getConnection(link: PvpLink, isFriendHere: boolean): Connection {
  if (!navigator.onLine) {
    return "offline";
  }
  return isFriendHere ? "here" : link.isOpen ? "away" : "offline";
}

interface Envelope {
  from: string;
  /** Whom it is for, or `null` for everyone else in the room. */
  to: string | null;
  messages: PvpMessage[];
}

/** A connection to everybody else in a room. */
export interface PvpLink {
  /** Whether messages can arrive right now. */
  readonly isOpen: boolean;
  /** @param to - The only one who should get it; default everyone */
  send(message: PvpMessage, to?: string | null): void;
  /** @param farewell - One last message, which still gets out if the page is left right after */
  close(farewell?: PvpMessage): void;
}

export interface PvpListener {
  onMessage: (message: PvpMessage, from: string) => void;
  /** The connection is there, or is there again. Messages may have been lost in the meantime. */
  onOpen: () => void;
}

export type PvpRole = "host" | "guest";
export type OpenLink = (code: string, role: PvpRole, listener: PvpListener) => PvpLink;

export function createRoomCode(): string {
  const picks = crypto.getRandomValues(new Uint32Array(CODE_LENGTH));
  return Array.from(picks, pick => CODE_LETTERS[pick % CODE_LETTERS.length]).join("");
}

/** @returns The code as it was made, or `null` if it cannot be one */
export function cleanRoomCode(input: string | null | undefined): string | null {
  const code = (input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === CODE_LENGTH ? code : null;
}

/** The relay passes messages on as they are, so they must not contain line breaks or commas. */
export function pack(envelope: Envelope): string {
  const bytes = new TextEncoder().encode(JSON.stringify(envelope));
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function unpack(data: string): Envelope {
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data), char => char.charCodeAt(0))));
}

/** Stays the same when the page is reloaded, so that a friend who does so gets their place back. */
function getOwnId(role: PvpRole): string {
  const key = `pokelocke_pvp_${role}`;
  const id = sessionStorage.getItem(key) ?? `${role}-${createRoomCode()}${createRoomCode()}`;
  sessionStorage.setItem(key, id);
  return id;
}

/**
 * Talk through the relay of the website, see `api/room.js`.
 * Messages arrive in order, but some can get lost while a connection is being restored.
 */
export const openRelayLink: OpenLink = (code, role, { onMessage, onOpen }) => {
  const self = getOwnId(role);
  const url = `api/room?code=${code}`;
  let queue: { message: PvpMessage; to: string | null }[] = [];
  let isSending = false;
  let isClosed = false;
  let source: EventSource;

  const connect = () => {
    source = new EventSource(url);
    source.onopen = onOpen;
    source.onmessage = ({ data }) => {
      const { from, to, messages } = unpack(data);
      if (from === self || (to !== null && to !== self)) {
        return;
      }
      for (const message of messages) {
        onMessage(message, from);
      }
    };
    source.onerror = () => {
      // The browser tries again by itself, unless the server answered with an error.
      if (source.readyState === EventSource.CLOSED && !isClosed) {
        setTimeout(() => !isClosed && connect(), RETRY_MS);
      }
    };
  };
  connect();

  const flush = async () => {
    while (queue.length > 0 && !isClosed) {
      const { to } = queue[0];
      const end = queue.findIndex(entry => entry.to !== to);
      const batch = end === -1 ? queue : queue.slice(0, end);
      const { length } = batch;
      const body = pack({ from: self, to, messages: batch.map(({ message }) => message) });
      const status = await fetch(url, { method: "POST", body, headers: { "Content-Type": "text/plain" } }).then(
        response => response.status,
        () => 0,
      );
      // Trying again only helps if the server or the connection was at fault.
      if (status >= 200 && status < 500) {
        queue = queue.slice(length);
      } else {
        await new Promise(resolve => setTimeout(resolve, RETRY_MS));
      }
    }
    isSending = false;
  };

  return {
    get isOpen() {
      return source.readyState === EventSource.OPEN;
    },
    send(message, to = null) {
      queue = [...queue, { message, to }];
      if (!isSending) {
        isSending = true;
        setTimeout(() => void flush(), BATCH_MS);
      }
    },
    close(farewell) {
      if (farewell && !isClosed) {
        const body = pack({ from: self, to: null, messages: [farewell] });
        void fetch(url, { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(
          () => {},
        );
      }
      isClosed = true;
      source.close();
    },
  };
};
