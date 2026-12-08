import jsPDF from "jspdf";
import { getLogoDataUrl } from "./pdfAssets";
import {
  ACCENT, BADGE, CONTENT_W, GUTTER, INK, M, MUTED, NAVY, PAGE_H, WHITE,
  drawFooter, setDraw, setFill, setText,
} from "./pdfPremiumKit";
import { DEFAULT_SHIP_TO, estimatedCharges, itemsSubtotal, lineTotal, type PurchaseOrder } from "./purchaseOrders";

/**
 * Supplier-facing purchase order in the layout of the PO template (company top left, title with date and
 * PO number top right, Vendor / Ship To, requisitioner row, item table, special instructions and totals,
 * contact line), in the AC Tech colours. It shows only what was ordered at the PO prices: never deliveries,
 * received quantities, actual costs or internal notes.
 */

const COMPANY_LINES = [
  "Unit 103, 1st Floor, FBR Arcade, Katipunan Ave, Quezon City",
  "0945 647 9905  ·  actechrepairph@gmail.com",
  "actechrepairph.com",
];

const money = (n: number) => (Number(n) || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "2026-12-08" → "12/08/2026" (read as a calendar date, so no time-zone shift). */
const fmtDate = (s: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  return m ? `${m[2]}/${m[3]}/${m[1]}` : "";
};

/** Visible part of the square logo PNG (the rest is transparent padding). */
const LOGO = { left: 0.1574, top: 0.2769, right: 0.8509, bottom: 0.675 };
const GRID: [number, number, number] = [150, 162, 182];
const ZEBRA: [number, number, number] = [246, 248, 252];
const ALERT: [number, number, number] = [200, 40, 55];
const FOOTER_RESERVE = 34;
const HEAD_H = 6.5;

export const purchaseOrderFilename = (po: Pick<PurchaseOrder, "po_number">) => `${po.po_number}.pdf`;

export const generatePurchaseOrderPdf = async (po: PurchaseOrder): Promise<Uint8Array> => {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  let logo = "";
  try { logo = await getLogoDataUrl(); } catch { /* optional */ }

  const L = M;
  const R = M + CONTENT_W;
  const lines = po.purchase_order_lines ?? [];
  const contactName = (po.requisitioner || "").trim();
  const contactNote =
    `If you have any questions about this purchase order, please contact ${contactName ? `${contactName} of ` : ""}` +
    "AC Tech Repair at 0945 647 9905 or actechrepairph@gmail.com. Please put the PO number on your delivery receipt and invoice.";

  // ── Company (top left) ──────────────────────────────────────────────────────────────────────────────
  const logoW = 40;
  const box = logoW / (LOGO.right - LOGO.left);
  const logoTop = 10;
  try {
    if (logo) doc.addImage(logo, "PNG", L - LOGO.left * box, logoTop - LOGO.top * box, box, box);
  } catch { /* logo optional */ }
  let leftY = logoTop + (LOGO.bottom - LOGO.top) * box + 5;
  doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); setText(doc, NAVY);
  doc.text("AC TECH REPAIR INC.", L, leftY);
  doc.setFont("helvetica", "normal"); doc.setFontSize(7.6); setText(doc, INK);
  COMPANY_LINES.forEach((t) => { leftY += 3.6; doc.text(t, L, leftY); });

  // ── Title, date and PO number (top right) ─────────────────────────────────────────────────────────────
  doc.setFont("helvetica", "bold"); doc.setFontSize(22); setText(doc, NAVY);
  doc.text("PURCHASE ORDER", R, 19, { align: "right" });
  const titleW = doc.getTextWidth("PURCHASE ORDER");
  setDraw(doc, ACCENT); doc.setLineWidth(0.7);
  doc.line(R - titleW, 21.6, R, 21.6);

  const infoRows: [string, string][] = [["DATE", fmtDate(po.order_date)], ["PO #", po.po_number]];
  if (po.expected_date) infoRows.push(["DELIVER BY", fmtDate(po.expected_date)]);
  const infoW = 42;
  let rightY = 26;
  infoRows.forEach(([label, value]) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); setText(doc, MUTED);
    doc.text(label, R - infoW - 2.5, rightY + 4.3, { align: "right" });
    setDraw(doc, GRID); doc.setLineWidth(0.25);
    doc.rect(R - infoW, rightY, infoW, 6.2);
    doc.setFontSize(8.8); setText(doc, INK);
    doc.text(value, R - infoW / 2, rightY + 4.3, { align: "center" });
    rightY += 7.6;
  });

  // Unapproved or cancelled orders say so, so nobody sends them to the supplier by mistake.
  const stamp =
    po.status === "Draft" || po.status === "Pending Approval" ? "DRAFT · NOT YET APPROVED"
      : po.status === "Cancelled" ? "CANCELLED · DO NOT FILL" : "";
  if (stamp) {
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); setText(doc, ALERT);
    doc.text(stamp, R, rightY + 3.2, { align: "right" });
    rightY += 6;
  }

  let y = Math.max(leftY, rightY) + 7;

  // ── Vendor and Ship To ──────────────────────────────────────────────────────────────────────────────
  const colW = (CONTENT_W - GUTTER) / 2;
  const headerBar = (x: number, top: number, w: number, label: string) => {
    setFill(doc, NAVY); doc.rect(x, top, w, HEAD_H, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); setText(doc, WHITE);
    doc.text(label, x + 3, top + 4.4);
  };
  type Txt = { t: string; bold?: boolean };
  const vendor: Txt[] = [{ t: po.supplier_name, bold: true }];
  if (po.supplier_contact) vendor.push({ t: `Attn: ${po.supplier_contact}` });
  (po.supplier_address || "").split("\n").forEach((t) => t.trim() && vendor.push({ t: t.trim() }));
  if (po.supplier_phone) vendor.push({ t: po.supplier_phone });
  if (po.supplier_email) vendor.push({ t: po.supplier_email });
  const shipTo: Txt[] = (po.ship_to?.trim() || DEFAULT_SHIP_TO)
    .split("\n").filter((t) => t.trim()).map((t, i) => ({ t: t.trim(), bold: i === 0 }));

  doc.setFontSize(8.4);
  const wrap = (items: Txt[]) => items.flatMap((it) => {
    doc.setFont("helvetica", it.bold ? "bold" : "normal");
    return (doc.splitTextToSize(it.t, colW - 6) as string[]).map((t) => ({ t, bold: it.bold }));
  });
  const vendorLines = wrap(vendor);
  const shipLines = wrap(shipTo);
  const bodyH = Math.max(vendorLines.length, shipLines.length) * 4 + 4;
  [[L, "VENDOR", vendorLines], [L + colW + GUTTER, "SHIP TO", shipLines]].forEach(([x, label, items]) => {
    const bx = x as number;
    headerBar(bx, y, colW, label as string);
    setDraw(doc, GRID); doc.setLineWidth(0.25);
    doc.rect(bx, y, colW, HEAD_H + bodyH);
    doc.setFontSize(8.4); setText(doc, INK);
    (items as Txt[]).forEach((it, i) => {
      doc.setFont("helvetica", it.bold ? "bold" : "normal");
      doc.text(it.t, bx + 3, y + HEAD_H + 4.6 + i * 4);
    });
  });
  y += HEAD_H + bodyH + 5;

  // ── Requisitioner / Ship via / F.O.B. / Shipping terms ──────────────────────────────────────────────
  const terms: [string, string][] = [
    ["REQUISITIONER", po.requisitioner || ""],
    ["SHIP VIA", po.ship_via || ""],
    ["F.O.B.", po.fob || ""],
    ["SHIPPING TERMS", po.shipping_terms || ""],
  ];
  const cellW = CONTENT_W / terms.length;
  setFill(doc, NAVY); doc.rect(L, y, CONTENT_W, HEAD_H, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(7.6); setText(doc, WHITE);
  terms.forEach(([label], i) => doc.text(label, L + cellW * i + cellW / 2, y + 4.4, { align: "center" }));
  setDraw(doc, WHITE); doc.setLineWidth(0.2);
  for (let i = 1; i < terms.length; i++) doc.line(L + cellW * i, y + 1.2, L + cellW * i, y + HEAD_H - 1.2);
  y += HEAD_H;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.4);
  const termLines = terms.map(([, v]) => (doc.splitTextToSize(v || "—", cellW - 4) as string[]).slice(0, 3));
  const termH = Math.max(...termLines.map((t) => t.length)) * 3.6 + 3.6;
  setDraw(doc, GRID); doc.setLineWidth(0.25);
  doc.rect(L, y, CONTENT_W, termH);
  setText(doc, INK);
  termLines.forEach((t, i) => {
    if (i > 0) doc.line(L + cellW * i, y, L + cellW * i, y + termH);
    doc.text(t, L + cellW * i + cellW / 2, y + 4.6, { align: "center" });
  });
  y += termH + 5;

  // ── Items ───────────────────────────────────────────────────────────────────────────────────────────
  const X = { desc: L + 28, qty: R - 78, unit: R - 62, total: R - 32 };
  const COLS = [X.desc, X.qty, X.unit, X.total];
  const descW = X.qty - X.desc - 5;

  const tableHeader = () => {
    setFill(doc, NAVY); doc.rect(L, y, CONTENT_W, 7, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(7.6); setText(doc, WHITE);
    doc.text("ITEM #", (L + X.desc) / 2, y + 4.7, { align: "center" });
    doc.text("DESCRIPTION", X.desc + 2.5, y + 4.7);
    doc.text("QTY", (X.qty + X.unit) / 2, y + 4.7, { align: "center" });
    doc.text("UNIT PRICE", (X.unit + X.total) / 2, y + 4.7, { align: "center" });
    doc.text("TOTAL", (X.total + R) / 2, y + 4.7, { align: "center" });
    setDraw(doc, WHITE); doc.setLineWidth(0.2);
    COLS.forEach((x) => doc.line(x, y + 1.2, x, y + 5.8));
    y += 7;
  };

  const newPage = (withHeader: boolean) => {
    drawFooter(doc, contactNote);
    doc.addPage();
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); setText(doc, NAVY);
    doc.text(`PURCHASE ORDER · ${po.po_number}`, L, M + 2);
    doc.setFont("helvetica", "normal"); setText(doc, MUTED);
    doc.text(`${po.supplier_name} · continued`, R, M + 2, { align: "right" });
    y = M + 7;
    if (withHeader) tableHeader();
  };
  const ensure = (h: number, withHeader = true) => {
    if (y + h > PAGE_H - FOOTER_RESERVE) newPage(withHeader);
  };

  tableHeader();
  lines.forEach((l, i) => {
    const detail = [l.brand, l.device_model, l.color, l.device_type].map((v) => (v || "").trim()).filter(Boolean).join(" · ");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.2);
    const nameLines = doc.splitTextToSize(l.part_name, descW) as string[];
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.4);
    const detailLines = detail ? (doc.splitTextToSize(detail, descW) as string[]) : [];
    const noteLines = l.notes?.trim() ? (doc.splitTextToSize(l.notes.trim(), descW) as string[]) : [];
    const itemLines = doc.splitTextToSize(l.part_id || "New item", X.desc - L - 4) as string[];
    const h = Math.max(7.5, nameLines.length * 3.6 + (detailLines.length + noteLines.length) * 3.3 + 3.6, itemLines.length * 3.3 + 3.6);
    ensure(h);

    if (i % 2 === 1) { setFill(doc, ZEBRA); doc.rect(L, y, CONTENT_W, h, "F"); }
    setDraw(doc, GRID); doc.setLineWidth(0.25);
    doc.rect(L, y, CONTENT_W, h);
    COLS.forEach((x) => doc.line(x, y, x, y + h));

    const top = y + 4.6;
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.4); setText(doc, l.part_id ? INK : MUTED);
    doc.text(itemLines, (L + X.desc) / 2, top, { align: "center" });

    let ty = top;
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.2); setText(doc, INK);
    doc.text(nameLines, X.desc + 2.5, ty);
    ty += nameLines.length * 3.6;
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.4); setText(doc, MUTED);
    if (detailLines.length) { doc.text(detailLines, X.desc + 2.5, ty - 0.3); ty += detailLines.length * 3.3; }
    if (noteLines.length) doc.text(noteLines, X.desc + 2.5, ty - 0.3);

    doc.setFontSize(8.4); setText(doc, INK);
    doc.text(String(l.quantity), (X.qty + X.unit) / 2, top, { align: "center" });
    doc.text(money(l.unit_cost), X.total - 2.5, top, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.text(money(lineTotal(l)), R - 2.5, top, { align: "right" });
    y += h;
  });

  // ── Special instructions and totals ─────────────────────────────────────────────────────────────────
  const subtotal = itemsSubtotal(lines);
  const total = subtotal + estimatedCharges(po);
  const totals: [string, string][] = [
    ["SUBTOTAL", money(subtotal)],
    ["TAX", money(po.tax_amount)],
    ["SHIPPING", money(po.shipping_fee)],
    ["OTHER", money(po.other_charges)],
  ];
  const ROW = 6.4;
  const totalsH = (totals.length + 1) * ROW;
  const notesW = X.qty - L - 4;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.2);
  const noteText = doc.splitTextToSize(po.notes?.trim() || "None.", notesW - 6) as string[];
  const notesBodyH = Math.max(totalsH - HEAD_H, noteText.length * 3.8 + 4.5);
  const approvedLine =
    po.approved_by_name && !["Draft", "Pending Approval", "Cancelled"].includes(po.status)
      ? `Approved by ${po.approved_by_name}${po.approved_at ? ` on ${fmtDate(po.approved_at)}` : ""}`
      : "";
  ensure(Math.max(totalsH, HEAD_H + notesBodyH) + (approvedLine ? 8 : 2), false);
  y += 4;
  const top = y;

  setFill(doc, BADGE); doc.rect(L, top, notesW, HEAD_H, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(7.8); setText(doc, NAVY);
  doc.text("COMMENTS OR SPECIAL INSTRUCTIONS", L + 3, top + 4.4);
  setDraw(doc, GRID); doc.setLineWidth(0.25);
  doc.rect(L, top, notesW, HEAD_H + notesBodyH);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.2); setText(doc, po.notes?.trim() ? INK : MUTED);
  doc.text(noteText, L + 3, top + HEAD_H + 4.6);
  if (approvedLine) {
    doc.setFontSize(7.4); setText(doc, MUTED);
    doc.text(approvedLine, L, top + HEAD_H + notesBodyH + 4.4);
  }

  let ty = top;
  totals.forEach(([label, value]) => {
    setDraw(doc, GRID); doc.setLineWidth(0.25);
    doc.rect(X.qty, ty, R - X.qty, ROW);
    doc.line(X.total, ty, X.total, ty + ROW);
    doc.setFont("helvetica", "bold"); doc.setFontSize(7.6); setText(doc, MUTED);
    doc.text(label, X.total - 2.5, ty + 4.3, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.4); setText(doc, INK);
    doc.text(value, R - 2.5, ty + 4.3, { align: "right" });
    ty += ROW;
  });
  setFill(doc, NAVY); doc.rect(X.qty, ty, R - X.qty, ROW + 0.6, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(8.6); setText(doc, WHITE);
  doc.text("TOTAL", X.total - 2.5, ty + 4.6, { align: "right" });
  doc.text(`PHP ${money(total)}`, R - 2.5, ty + 4.6, { align: "right" });

  drawFooter(doc, contactNote);
  return new Uint8Array(doc.output("arraybuffer"));
};
