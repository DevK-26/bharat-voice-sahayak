// Phone-number helpers shared by the store, the exports and the logger-facing code.

/** Twilio sends E.164 ("+919876543210"). Anything else ("anonymous", "client:x", junk) -> ''. */
export function normalizePhone(value) {
  const v = String(value ?? '').trim().replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{6,14}$/.test(v) ? v : '';
}

/** "+919876543210" -> "+XXXXXXXX3210". Used wherever numbers are shown (dashboard, API, CSV). */
export function maskPhone(value) {
  const p = normalizePhone(value);
  if (!p) return 'unknown';
  return `+${'X'.repeat(p.length - 5)}${p.slice(-4)}`;
}
