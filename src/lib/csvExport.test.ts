import { describe, expect, it } from "vitest";
import { buildCsv, buildSectionedCsv, csvFilename, escapeCsvCell } from "./csvExport";

describe("escapeCsvCell", () => {
  it("leaves plain values untouched", () => {
    expect(escapeCsvCell("Cash")).toBe("Cash");
    expect(escapeCsvCell(6500)).toBe("6500");
    expect(escapeCsvCell(true)).toBe("true");
  });

  it("writes empty cells for null and undefined", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("quotes values containing a comma, a quote or a line break", () => {
    expect(escapeCsvCell("LCD, OEM")).toBe('"LCD, OEM"');
    expect(escapeCsvCell('17" Pro')).toBe('"17"" Pro"');
    expect(escapeCsvCell("line one\nline two")).toBe('"line one\nline two"');
  });

  it("keeps a Peso sign readable instead of treating it as a formula", () => {
    expect(escapeCsvCell("Php 7,560.00")).toBe('"Php 7,560.00"');
    expect(escapeCsvCell("=SUM(A1)")).toBe("=SUM(A1)");
  });
});

describe("buildCsv", () => {
  it("puts the header first, one line per row, and starts with a UTF-8 BOM", () => {
    const csv = buildCsv(["ID", "Name"], [["AC1", "Dela Cruz, Juan"], ["AC2", 'Said "ok"']]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe("ID,Name");
    expect(lines[1]).toBe('AC1,"Dela Cruz, Juan"');
    expect(lines[2]).toBe('AC2,"Said ""ok"""');
  });

  it("keeps the column count when a row is short or has empty cells", () => {
    const csv = buildCsv(["A", "B", "C"], [["x", null, undefined]]).slice(1);
    expect(csv.split("\n")).toEqual(["A,B,C", "x,,"]);
  });
});

describe("csvFilename", () => {
  it("appends today's date to the prefix", () => {
    expect(csvFilename("transactions")).toBe(
      `transactions-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  });
});

describe("buildSectionedCsv", () => {
  it("writes titled sections separated by a blank line with a UTF-8 BOM", () => {
    const csv = buildSectionedCsv([
      { title: "SUMMARY", headers: ["Metric", "Value"], rows: [["Sales", 12500]] },
      { title: "BREAKDOWN", headers: ["Method", "Amount"], rows: [["Cash", 10000], ["GCash", 2500]] },
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\n")).toEqual([
      "SUMMARY",
      "Metric,Value",
      "Sales,12500",
      "",
      "BREAKDOWN",
      "Method,Amount",
      "Cash,10000",
      "GCash,2500",
    ]);
  });
});
