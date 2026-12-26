// CSV export helpers (RFC 4180 quoting + spreadsheet formula-injection guard). No dependencies.

/**
 * One CSV cell. Quotes when the value contains a comma, quote, CR or LF (quotes doubled). A value that a
 * spreadsheet would treat as a formula (starts with = + - @, tab or CR) gets a leading apostrophe so it is
 * shown as text instead of being evaluated.
 */
export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** @param {string[]} headers @param {Array<Array<unknown>>} rows */
export function toCsv(headers, rows) {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
