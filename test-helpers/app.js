// Shared test helper (not a test file: node --test only picks up *.test.js).
import { buildConfig } from '../src/config.js';
import { createServer } from '../src/server.js';
import { createStore } from '../src/store.js';
import { memoryLogger } from '../src/logger.js';
import { signatureEnforced } from '../src/config.js';
import { twilioSignature } from '../src/security.js';

const form = (obj) => new URLSearchParams(obj).toString();

/** Start a loopback server with an in-memory store. Returns helpers and a stop() function. */
export async function startApp({ env = {}, smsSender, store, dataClient, ...options } = {}) {
  const config = buildConfig({ DATA_MODE: 'sample', PUBLIC_BASE_URL: 'https://voice.example.test', STORE_PATH: ':memory:', ...env });
  const db = store ?? createStore({ path: ':memory:', logger: { log() {} } });
  const { logger, lines: logs } = memoryLogger();
  const server = createServer({ config, store: db, smsSender, dataClient, logger, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  // When the config enforces Twilio signatures (auth token + explicit PUBLIC_BASE_URL), sign requests like Twilio would.
  const signed = signatureEnforced(config);
  const post = (path, body = {}, headers = {}) => {
    const sig = signed ? { 'X-Twilio-Signature': twilioSignature(config.twilioAuthToken, `${config.publicBaseUrl}${path}`, new URLSearchParams(body)) } : {};
    return fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...sig, ...headers }, body: form(body) });
  };
  /** POST a webhook and return { xml, next } where next is the action path+query for the following turn. */
  const turn = async (path, body) => {
    const xml = await (await post(path, body)).text();
    const m = /<Gather[^>]* action="([^"]+)"/.exec(xml);
    const next = m ? (() => { const u = new URL(m[1].replace(/&amp;/g, '&')); return `${u.pathname}${u.search}`; })() : null;
    return { xml, next };
  };
  const stats = async () => (await fetch(`${base}/api/stats`)).json();
  return {
    base, db, server, post, turn, stats, logs, config,
    stop: async () => { await server.smsIdle(); await new Promise((resolve) => server.close(resolve)); },
  };
}
