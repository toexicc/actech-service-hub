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

export interface CsvSection {
  title: string;
  headers: string[];
  rows: CsvCell[][];
}

/**
 * Builds a multi-section CSV (summary + tables separated by blank lines) with
 * the same escaping and UTF-8 BOM used by single-table exports.
 */
export const buildSectionedCsv = (sections: CsvSection[]): string => {
  const lines: string[] = [];
  sections.forEach((sec, idx) => {
    if (idx > 0) lines.push("");
    lines.push(escapeCsvCell(sec.title));
    if (sec.headers.length > 0) lines.push(sec.headers.map(escapeCsvCell).join(","));
    sec.rows.forEach((row) => lines.push(row.map(escapeCsvCell).join(",")));
  });
  return "\uFEFF" + lines.join("\n");
};

/** `transactions-2026-12-02.csv` */
export const csvFilename = (prefix: string): string =>
  `${prefix}-${new Date().toISOString().slice(0, 10)}.csv`;

const triggerCsvDownload = (filename: string, csvText: string): void => {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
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
  triggerCsvDownload(filename, buildCsv(headers, rows));
};

/** Triggers a browser download of a multi-section CSV (e.g. summary + tables). */
export const downloadSectionedCsv = (filename: string, sections: CsvSection[]): void => {
  triggerCsvDownload(filename, buildSectionedCsv(sections));
};
