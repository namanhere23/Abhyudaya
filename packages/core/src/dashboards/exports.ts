/** Export rules (FR-DSH-05): every file carries who exported it and when; large athlete exports need approval. */
export interface WatermarkInput {
  userName: string;
  positionTitle: string;
  /** ISO timestamp of the export. */
  at: string;
  exportId: string;
}

/** The watermark line printed on every exported file. Times are shown in IST. */
export function watermarkText(w: WatermarkInput): string {
  const ist = new Date(new Date(w.at).getTime() + 330 * 60_000);
  const stamp = `${ist.toISOString().slice(8, 10)}-${ist.toISOString().slice(5, 7)}-${ist.toISOString().slice(0, 4)} ${ist.toISOString().slice(11, 16)} IST`;
  return `Khel Pragati export ${w.exportId} by ${w.userName} (${w.positionTitle}) at ${stamp}. Restricted: do not share outside the department.`;
}

/** Whether an export of this many athlete rows needs the Directorate's approval. */
export const exportNeedsApproval = (athleteRows: number, limit: number, canApprove: boolean): boolean =>
  !canApprove && athleteRows > limit;

/** CSV cell quoting (RFC 4180), with formula injection guarded: cells starting =,+,-,@ get a leading quote. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'string' ? v : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A CSV document: watermark comment line, header, rows. */
export function exportCsv(
  watermark: string,
  columns: { key: string; label: string }[],
  rows: Record<string, unknown>[],
): string {
  const lines = [`# ${watermark}`, columns.map((c) => csvCell(c.label)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c.key])).join(','));
  return `${lines.join('\r\n')}\r\n`;
}
