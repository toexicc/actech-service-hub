// Shared CSV download helper. Every "Download CSV" button in the app builds its
// file through these functions so escaping, the Excel BOM and the blob download
// behave the same everywhere.

export type CsvCell = string | number | boolean | null | undefined;

/**
 * Quotes a cell only when it needs it. A value containing a comma, a quote or a
 * line break is wrapped in quotes, and inner quotes are doubled — the CSV rule
 * Excel and Google Sheets both read back.
 */
export const escapeCsvCell = (value: CsvCell): string => {
  if (value === null || value === undefined) return "";
  const s = typeof value === "string" ? value : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * Builds CSV text with a UTF-8 BOM so Excel opens Peso signs and names with
 * accents correctly instead of mangling them.
 */
export const buildCsv = (headers: string[], rows: CsvCell[][]): string => {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(","));
  return "\uFEFF" + lines.join("\n");
};

/** `transactions-2026-12-02.csv` */
export const csvFilename = (prefix: string): string =>
  `${prefix}-${new Date().toISOString().slice(0, 10)}.csv`;

/** Triggers a browser download of the given CSV. */
export const downloadCsv = ({
  filename,
  headers,
  rows,
}: {
  filename: string;
  headers: string[];
  rows: CsvCell[][];
}): void => {
  const blob = new Blob([buildCsv(headers, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke later: Safari can drop the download if the URL dies right after the click.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};
