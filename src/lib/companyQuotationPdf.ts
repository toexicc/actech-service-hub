import jsPDF from "jspdf";
import { getLogoDataUrl } from "./pdfAssets";
import {
  ACCENT, CONTENT_W, INK, M, MUTED, NAVY, PAGE_H, WHITE,
  drawFooter, drawLetterhead, drawMetaCard, setDraw, setFill, setText,
} from "./pdfPremiumKit";
import { conformeName, lineAmount, lineUnitPrice, quoteTotals, type QuotePayload } from "./companyQuotation";

const peso = (n: number) =>
  "PHP " + (Number(n) || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`;
};

const DISCLAIMER =
  "*This document is not valid for claim of input tax. Prices are VAT-inclusive where VAT is shown. " +
  "Parts are subject to availability. For queries please contact actechrepairph@gmail.com.";

const FOOTER_RESERVE = 34;
/** Table grid: darker than the soft card border so the borders still show when printed. */
const GRID: [number, number, number] = [150, 162, 182];
const ZEBRA: [number, number, number] = [246, 248, 252];
const LINE_H = 3.5;
const ROW_H = 6.5;

/**
 * Billing statement in the AC Tech letterhead layout: a fully bordered services table, totals as bordered
 * rows under it, and the "Conforme" signature block (signature line over the company representative's name,
 * then a Date line) as on the old Google Sheet billing statement.
 * `opts.representative` is the company's current registered representative, used for quotations saved
 * before the representative was stored on the quotation.
 */
export const generateCompanyQuotationPdf = async (
  quotationNo: string,
  p: QuotePayload,
  opts: { representative?: string | null } = {},
): Promise<Uint8Array> => {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  let logo = "";
  try { logo = await getLogoDataUrl(); } catch { /* optional */ }

  // Column edges of the services table.
  const L = M;
  const R = M + CONTENT_W;
  const X = { no: L + 10, price: R - 68, qty: R - 40, amt: R - 28 };
  const COLS = [X.no, X.price, X.qty, X.amt];
  const descX = X.no + 2.5;
  const descW = X.price - X.no - 5;

  let y = drawLetterhead(doc, logo, "Billing Statement");
  y = drawMetaCard(
    doc, y,
    [["person", "Customer Name", p.customerName || "N/A"], ["clipboard", "Company Name", p.companyName || "N/A"]],
    [["ticket", "Quotation No.", quotationNo], ["calendar", "Date", fmtDate(p.date)]],
  );

  /** Outer border plus column lines for one row of the table. */
  const grid = (top: number, h: number, cols: number[] = COLS) => {
    setDraw(doc, GRID); doc.setLineWidth(0.25);
    doc.rect(L, top, CONTENT_W, h);
    cols.forEach((x) => doc.line(x, top, x, top + h));
  };

  const tableHeader = () => {
    const h = 8;
    setFill(doc, NAVY); doc.rect(L, y, CONTENT_W, h, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); setText(doc, WHITE);
    doc.text("NO.", (L + X.no) / 2, y + 5.3, { align: "center" });
    doc.text("PRODUCT DESCRIPTION", descX, y + 5.3);
    doc.text("PRICE", (X.price + X.qty) / 2, y + 5.3, { align: "center" });
    doc.text("QTY", (X.qty + X.amt) / 2, y + 5.3, { align: "center" });
    doc.text("AMOUNT", (X.amt + R) / 2, y + 5.3, { align: "center" });
    setDraw(doc, WHITE); doc.setLineWidth(0.2);
    COLS.forEach((x) => doc.line(x, y + 1.2, x, y + h - 1.2));
    setDraw(doc, NAVY); doc.setLineWidth(0.25); doc.rect(L, y, CONTENT_W, h);
    y += h;
  };

  const newPage = (withHeader: boolean) => {
    drawFooter(doc, DISCLAIMER);
    doc.addPage();
    // Continuation pages: compact strip instead of the full letterhead.
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); setText(doc, NAVY);
    doc.text(`BILLING STATEMENT · ${quotationNo}`, L, M + 2);
    doc.setFont("helvetica", "normal"); setText(doc, MUTED);
    doc.text(`${p.companyName} · continued`, R, M + 2, { align: "right" });
    y = M + 7;
    if (withHeader) tableHeader();
  };
  const ensure = (h: number, withHeader = true) => {
    if (y + h > PAGE_H - FOOTER_RESERVE) newPage(withHeader);
  };

  tableHeader();
  ensure(ROW_H);
  grid(y, ROW_H);
  doc.setFont("helvetica", "bold"); doc.setFontSize(8); setText(doc, NAVY);
  doc.text("Diagnosis and Quotation", descX, y + 4.4);
  y += ROW_H;

  p.lines.forEach((l, i) => {
    const parts: { t: string; bold?: boolean; color?: [number, number, number] }[] = [];
    parts.push({ t: `Serial Number: ${l.serial || "N/A"}   ·   Model: ${l.model || "N/A"}`, bold: true });
    if (l.serviceId) parts.push({ t: `Ticket: ${l.serviceId}`, color: MUTED });
    parts.push({ t: "Issue(s) reported:", bold: true, color: NAVY });
    parts.push({ t: l.issue || "N/A" });
    if (l.partsRequested) { parts.push({ t: "Part(s) requested:", bold: true, color: NAVY }); parts.push({ t: l.partsRequested }); }
    if (l.solutions.length) {
      parts.push({ t: "Solution:", bold: true, color: NAVY });
      l.solutions.forEach((s, k) => {
        parts.push({ t: `${k + 1}. ${s.name} — ${peso(s.cost)}${s.warranty ? ` · Warranty: ${s.warranty}` : ""}` });
      });
    }
    if (l.notes) l.notes.split("\n").forEach((n) => n.trim() && parts.push({ t: n.trim(), color: MUTED }));

    doc.setFontSize(7.8);
    const wrapped = parts.map((x) => ({ ...x, lines: doc.splitTextToSize(x.t, descW) as string[] }));
    const h = wrapped.reduce((s, x) => s + x.lines.length * LINE_H, 0) + 4.5;
    ensure(h);
    const top = y;
    if (i % 2 === 1) { setFill(doc, ZEBRA); doc.rect(L, top, CONTENT_W, h, "F"); }
    const base = top + 4.2;
    doc.setFont("helvetica", "bold"); setText(doc, INK);
    doc.text(String(i + 1), (L + X.no) / 2, base, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.text(peso(lineUnitPrice(l)), X.qty - 2.5, base, { align: "right" });
    doc.text(String(l.quantity || 1), (X.qty + X.amt) / 2, base, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.text(peso(lineAmount(l)), R - 2.5, base, { align: "right" });
    let ty = base;
    wrapped.forEach((x) => {
      doc.setFont("helvetica", x.bold ? "bold" : "normal");
      setText(doc, x.color ?? INK);
      doc.text(x.lines, descX, ty);
      ty += x.lines.length * LINE_H;
    });
    grid(top, h);
    y += h;
  });

  // Totals as bordered rows under the PRICE / QTY / AMOUNT columns; the estimated timeframe sits in a
  // bordered box beside them, under the description column.
  const t = quoteTotals(p);
  const rows: [string, string][] = [];
  if (t.discount > 0) rows.push(["Discount", "- " + peso(t.discount)]);
  if (p.vatIncluded) { rows.push(["Sub Total", peso(t.subTotal)]); rows.push(["Add: VAT 12%", peso(t.vat)]); }
  const totalsH = (rows.length + 1) * ROW_H;
  doc.setFontSize(7.8);
  const tl = p.timeframe?.trim() ? (doc.splitTextToSize(p.timeframe.trim(), X.price - L - 6) as string[]) : [];
  const tfH = tl.length ? tl.length * LINE_H + 9 : 0;
  const wl = p.warranty?.trim() ? (doc.splitTextToSize(`Warranty: ${p.warranty.trim()}`, R - X.price - 4) as string[]) : [];
  const warrantyH = wl.length ? wl.length * 3.4 + 3 : 0;
  ensure(Math.max(totalsH + warrantyH, tfH) + 1, false);
  const top = y;

  doc.setFontSize(8);
  rows.forEach(([k, v], idx) => {
    const ry = top + idx * ROW_H;
    setDraw(doc, GRID); doc.setLineWidth(0.25);
    doc.rect(X.price, ry, R - X.price, ROW_H);
    doc.line(X.amt, ry, X.amt, ry + ROW_H);
    doc.setFont("helvetica", "normal"); setText(doc, MUTED); doc.text(k, X.price + 2.5, ry + 4.4);
    setText(doc, INK); doc.text(v, R - 2.5, ry + 4.4, { align: "right" });
  });
  const fy = top + rows.length * ROW_H;
  setFill(doc, NAVY); doc.rect(X.price, fy, R - X.price, ROW_H, "F");
  setDraw(doc, NAVY); doc.setLineWidth(0.25); doc.rect(X.price, fy, R - X.price, ROW_H);
  doc.setFont("helvetica", "bold"); doc.setFontSize(8.6); setText(doc, WHITE);
  doc.text("FINAL AMOUNT", X.price + 2.5, fy + 4.4);
  doc.text(peso(t.finalAmount), R - 2.5, fy + 4.4, { align: "right" });
  if (wl.length) {
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.6); setText(doc, ACCENT);
    doc.text(wl, X.price + 1, fy + ROW_H + 4);
  }

  if (tl.length) {
    const h = Math.max(tfH, totalsH);
    setDraw(doc, GRID); doc.setLineWidth(0.25); doc.rect(L, top, X.price - L, h);
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); setText(doc, NAVY);
    doc.text("ESTIMATED TIMEFRAME", L + 3, top + 5);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.8); setText(doc, INK);
    doc.text(tl, L + 3, top + 9.5);
  }
  y = top + Math.max(totalsH + warrantyH, tfH);

  // Conforme: signature line over the company representative's name, then a Date line.
  const SIG_H = 42;
  y += 9;
  ensure(SIG_H, false);
  const sx1 = L + 24;
  const sx2 = L + 104;
  const mid = (sx1 + sx2) / 2;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); setText(doc, INK);
  doc.text("Conforme:", L, y);
  let sy = y + 13;
  setDraw(doc, INK); doc.setLineWidth(0.3);
  doc.line(sx1, sy, sx2, sy);
  const name = conformeName(p, opts.representative);
  if (name) {
    doc.setFont("helvetica", "bold");
    doc.text(name, mid, sy + 4.5, { align: "center" });
  }
  sy += 17;
  doc.line(sx1, sy, sx2, sy);
  doc.setFont("helvetica", "normal");
  doc.text("Date", mid, sy + 4.5, { align: "center" });
  y = sy + 8;

  drawFooter(doc, DISCLAIMER);
  return new Uint8Array(doc.output("arraybuffer"));
};
