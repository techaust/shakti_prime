// The CSV files the screens download (the import's reconciliation, FN3's ageing view): one way of
// writing a field, so no file opens a value as a spreadsheet formula. Pure, so the screens and
// their tests share it.

/** One CSV field: quoted when it holds a comma, a quote or a line break, and never read as a formula. */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Rows of fields as a CSV file's text, each line ended by CR LF. */
export function csvText(rows: readonly (readonly string[])[]): string {
  return `${rows.map((row) => row.map(csvField).join(',')).join('\r\n')}\r\n`;
}
