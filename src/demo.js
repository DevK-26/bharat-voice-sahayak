// Browser demo sessions for POST /api/demo/turn.
//
// The demo drives the same handleTurn() that answers /voice; this module only remembers, per visitor, the
// conversation state handleTurn hands back (a small { step, intent, crop, city, retries, lang? } object), the way a
// Twilio call carries it in the action URL. Nothing else is kept: no text, no history, no phone number, no store.
//
//  - In memory only. A restart of the server ends every demo conversation, which is fine for a demo.
//  - Idle TTL: a session that has not been used for `ttlMs` is gone; a turn renews it.
//  - Hard cap: at most `maxSessions` live at once. When full, expired ones go first, then the least recently used.
//  - No timers: expiry is checked on access, so the process is never kept alive by this module.

import { randomBytes } from 'node:crypto';

export const DEMO_TTL_MS = 10 * 60 * 1000;
export const DEMO_MAX_SESSIONS = 500;
export const DEMO_MAX_TEXT_CHARS = 300; // a spoken sentence or two; the longest menu answer is a few words
export const DEMO_MAX_BODY_BYTES = 4096; // JSON envelope around at most 300 characters (each up to 4 bytes of UTF-8)

const SESSION_ID = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * @param {{ now?: () => number, ttlMs?: number, maxSessions?: number }} [options]
 */
export function createDemoSessions({ now = Date.now, ttlMs = DEMO_TTL_MS, maxSessions = DEMO_MAX_SESSIONS } = {}) {
  // A Map iterates in insertion order and every touch re-inserts, so the first entry is always the least recently used.
  const sessions = new Map(); // id -> { state, defaultLang, lastSeen }

  const expired = (entry, at) => at - entry.lastSeen > ttlMs;

  function sweep(at) {
    for (const [id, entry] of sessions) {
      if (!expired(entry, at)) break; // everything after this one was used more recently
      sessions.delete(id);
    }
  }

  return {
    /** The live session for an id, or null if the id is malformed, unknown or expired. Does not renew it. */
    get(id) {
      if (typeof id !== 'string' || !SESSION_ID.test(id)) return null;
      const entry = sessions.get(id);
      if (!entry) return null;
      if (expired(entry, now())) {
        sessions.delete(id);
        return null;
      }
      return entry;
    },

    /** Start a session; returns its new random id. Makes room first, so the cap is never exceeded. */
    create({ state, defaultLang }) {
      const at = now();
      sweep(at);
      while (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value);
      const id = randomBytes(18).toString('base64url');
      sessions.set(id, { state, defaultLang, lastSeen: at });
      return id;
    },

    /** Save the state after a turn and mark the session as just used. */
    update(id, state) {
      const entry = sessions.get(id);
      if (!entry) return;
      sessions.delete(id);
      sessions.set(id, { ...entry, state, lastSeen: now() });
    },

    /** End a session (the call said goodbye). */
    end(id) {
      sessions.delete(id);
    },

    get size() {
      return sessions.size;
    },
  };
}
