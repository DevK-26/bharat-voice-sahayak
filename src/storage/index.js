// Storage factory + the store interface.
//
// Interface (every adapter implements it; the server only awaits these, so sync or async both work):
//   mode: 'file' | 'memory' | 'postgres'      info: { mode, reason, recoveredFromCorrupt }
//   getCaller(phone) touchCaller(phone, {name}) updateCaller(phone, fields)
//   addBooking({from, slot, dataMode}) listBookings()
//   logCall(entry) updateCall(id, {sms}) stats()
//
// Default is the JSON-file store (src/store.js). The Postgres adapter is used ONLY when DATABASE_URL is set AND a
// `pg`-compatible driver can be imported. This repo ships no driver (zero dependencies), so today setting
// DATABASE_URL logs `storage_fallback` and keeps the JSON store: Postgres has never been run live here.

import { createStore } from '../store.js';
import { createPostgresStore } from './postgres.js';

export const STORE_METHODS = ['getCaller', 'touchCaller', 'updateCaller', 'addBooking', 'listBookings', 'logCall', 'updateCall', 'stats'];

/** Throws if `store` does not implement the interface (used by the factory and by the contract tests). */
export function assertStoreInterface(store) {
  const missing = STORE_METHODS.filter((m) => typeof store?.[m] !== 'function');
  if (missing.length || typeof store.mode !== 'string' || typeof store.info !== 'object') {
    throw new TypeError(`store is missing: ${[...missing, ...(typeof store?.mode === 'string' ? [] : ['mode'])].join(', ')}`);
  }
  return store;
}

/**
 * @param {{ config: object, logger?: object, importDriver?: () => Promise<object> }} options
 *   `importDriver` is injectable for tests; the default tries `import('pg')`.
 */
export async function createStorage({ config, logger, importDriver = () => import('pg') } = {}) {
  const json = () => assertStoreInterface(createStore({ path: config.storePath, ...(logger ? { logger } : {}) }));
  if (!config?.databaseUrl) return json();
  try {
    const mod = await importDriver();
    const Pool = mod.Pool ?? mod.default?.Pool;
    if (typeof Pool !== 'function') throw Object.assign(new Error('no Pool export'), { code: 'driver_unusable' });
    const pool = new Pool({ connectionString: config.databaseUrl });
    const store = createPostgresStore({ client: pool });
    await store.init();
    return assertStoreInterface(store);
  } catch (err) {
    // Reason code only: connection errors can echo the connection string.
    const reason = err?.code === 'ERR_MODULE_NOT_FOUND' ? 'driver_not_installed' : typeof err?.code === 'string' ? err.code.slice(0, 40) : 'unavailable';
    logger?.warn?.('storage_fallback', { wanted: 'postgres', using: 'json', reason });
    return json();
  }
}
