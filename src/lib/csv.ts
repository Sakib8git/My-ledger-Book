/**
 * Minimal RFC 4180 CSV writer for spreadsheet exports.
 *
 * - Cells containing a comma, quote, CR/LF, or leading/trailing spaces are quoted,
 *   with embedded quotes doubled.
 * - Rows end with CRLF, which both Excel and Google Sheets expect.
 * - Output starts with a UTF-8 byte-order mark so Excel decodes Bangla text and
 *   the taka sign correctly instead of guessing a legacy code page.
 */

export const UTF8_BOM = '﻿';

export type CsvCell = string | number | null | undefined;

/**
 * Neutralises spreadsheet formula injection: user-entered text that starts with
 * = + - @ (or a tab/CR) would otherwise run as a formula when the file is opened.
 * Apply to free text only — numeric cells stay real numbers.
 */
export function safeText(value: string | null | undefined): string {
  if (!value) return '';
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function escapeCsvCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) return '';
  const text = typeof cell === 'number' ? (Number.isFinite(cell) ? String(cell) : '') : cell;
  return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: CsvCell[][], options: { bom?: boolean } = {}): string {
  const body = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return `${options.bom === false ? '' : UTF8_BOM}${body}\r\n`;
}

/** Percentage rounded to 2 decimals, or null (empty cell) when undefined. */
export function csvPercent(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}
