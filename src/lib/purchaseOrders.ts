/**
 * Purchase orders (Inventory → Purchase Orders). Pure helpers shared by the screens and the PDF; the database
 * functions (po_save_draft, po_submit, po_approve, po_receive, po_close, po_cancel…) enforce the same rules.
 */

export const PO_STATUSES = [
  "Draft",
  "Pending Approval",
  "Ordered",
  "Partially Completed",
  "Completed",
  "Closed",
  "Cancelled",
] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

export const PO_STATUS_HINT: Record<PoStatus, string> = {
  Draft: "Being prepared. Not sent for approval yet.",
  "Pending Approval": "Waiting for a manager (not the person who made it) to approve.",
  Ordered: "Approved and ordered. Waiting for the delivery.",
  "Partially Completed": "Part of the order has arrived.",
  Completed: "Everything ordered has arrived.",
  Closed: "Partly received; the rest won't be ordered.",
  Cancelled: "Cancelled before anything arrived.",
};

/** Waiting for deliveries. */
export const isReceivable = (s: string | null | undefined) => s === "Ordered" || s === "Partially Completed";
export const isFinished = (s: string | null | undefined) => s === "Completed" || s === "Closed" || s === "Cancelled";

export type PoTone = "draft" | "pending" | "ordered" | "partial" | "done" | "closed" | "cancelled";
export const poStatusTone = (s: string): PoTone =>
  s === "Pending Approval" ? "pending"
    : s === "Ordered" ? "ordered"
      : s === "Partially Completed" ? "partial"
        : s === "Completed" ? "done"
          : s === "Closed" ? "closed"
            : s === "Cancelled" ? "cancelled"
              : "draft";

/** Still waiting for items after the expected delivery date (dates as "YYYY-MM-DD", today in Manila). */
export const isLate = (po: Pick<PurchaseOrder, "status" | "expected_date">, todayKey: string) =>
  isReceivable(po.status) && !!po.expected_date && po.expected_date.slice(0, 10) < todayKey;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-08" → "Dec 8, 2026". Read as a calendar date, so it never shifts a day across time zones. */
export const formatPoDate = (d: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? ""));
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : "";
};

/**
 * One per delivery form: the database ignores a second save with the same key (double click, retry).
 * The database expects a UUID, so older browsers without crypto.randomUUID get one in the same format.
 */
export const newReceiptKey = (): string => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch { /* fall through */ }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r % 4) + 8).toString(16);
  });
};

/** What a delivery cost: items at the prices paid plus the charges billed with it. */
export const receiptTotal = (r: Pick<PoReceipt, "shipping_fee" | "tax_amount" | "other_charges" | "purchase_order_receipt_lines">) =>
  round2(
    (r.purchase_order_receipt_lines ?? []).reduce((s, l) => s + num(l.quantity) * num(l.unit_cost), 0) +
      num(r.shipping_fee) + num(r.tax_amount) + num(r.other_charges),
  );

export interface PoLine {
  id?: string;
  po_id?: string;
  line_no?: number;
  part_id: string | null;
  part_name: string;
  device_type?: string | null;
  brand?: string | null;
  device_model?: string | null;
  color?: string | null;
  quantity: number;
  unit_cost: number;
  received_qty?: number;
  received_cost?: number;
  notes?: string | null;
}

export interface PoReceiptLine {
  id: string;
  receipt_id: string;
  line_id: string;
  part_id: string | null;
  quantity: number;
  unit_cost: number;
}

export interface PoReceipt {
  id: string;
  po_id: string;
  receipt_key?: string;
  received_at: string;
  received_by_name: string | null;
  reference: string | null;
  shipping_fee: number;
  tax_amount: number;
  other_charges: number;
  notes: string | null;
  purchase_order_receipt_lines?: PoReceiptLine[];
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  status: PoStatus;
  supplier_id: string | null;
  supplier_name: string;
  supplier_contact: string | null;
  supplier_phone: string | null;
  supplier_email: string | null;
  supplier_address: string | null;
  order_date: string;
  expected_date: string | null;
  ship_to: string | null;
  requisitioner: string | null;
  ship_via: string | null;
  fob: string | null;
  shipping_terms: string | null;
  shipping_fee: number;
  tax_amount: number;
  other_charges: number;
  notes: string | null;
  internal_notes: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
  submitted_by_name: string | null;
  approved_at: string | null;
  approved_by: string | null;
  approved_by_name: string | null;
  completed_at: string | null;
  closed_at: string | null;
  closed_by_name: string | null;
  close_reason: string | null;
  cancelled_at: string | null;
  cancelled_by_name: string | null;
  cancel_reason: string | null;
  purchase_order_lines?: PoLine[];
  purchase_order_receipts?: PoReceipt[];
}

export interface Supplier {
  id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
}

/** Where deliveries go, printed under SHIP TO unless the PO says otherwise. */
export const DEFAULT_SHIP_TO =
  "AC Tech Repair Inc.\nUnit 103, 1st Floor, FBR Arcade, Katipunan Ave, Quezon City\n0945 647 9905";


export const lineTotal = (l: Pick<PoLine, "quantity" | "unit_cost">) => round2(num(l.quantity) * num(l.unit_cost));
export const remainingQty = (l: Pick<PoLine, "quantity" | "received_qty">) => Math.max(0, num(l.quantity) - num(l.received_qty));
export const estimatedCharges = (po: Pick<PurchaseOrder, "shipping_fee" | "tax_amount" | "other_charges">) =>
  round2(num(po.shipping_fee) + num(po.tax_amount) + num(po.other_charges));
export const itemsSubtotal = (lines: Pick<PoLine, "quantity" | "unit_cost">[]) => round2(lines.reduce((s, l) => s + lineTotal(l), 0));

export interface PoCosts {
  /** Ordered items at the PO prices plus the PO's charges. */
  estimated: number;
  /** What the received items actually cost. */
  receivedValue: number;
  /** Shipping, tax and other charges recorded on deliveries. */
  actualCharges: number;
  /** receivedValue + actualCharges. */
  actual: number;
  /** Still to pay while deliveries are expected: items not received yet at the PO price, plus charges not billed yet. */
  outstanding: number;
  /** Price difference on what was received: actual cost minus the PO price for the same units (+ = paid more). */
  priceVariance: number;
  orderedUnits: number;
  receivedUnits: number;
  /** Received units / ordered units, 0..1. */
  progress: number;
}

export const poCosts = (po: Pick<PurchaseOrder, "status" | "shipping_fee" | "tax_amount" | "other_charges" | "purchase_order_lines" | "purchase_order_receipts">): PoCosts => {
  const lines = po.purchase_order_lines ?? [];
  const receipts = po.purchase_order_receipts ?? [];
  const estimated = round2(itemsSubtotal(lines) + estimatedCharges(po));
  const receivedValue = round2(lines.reduce((s, l) => s + num(l.received_cost), 0));
  const actualCharges = round2(receipts.reduce((s, r) => s + num(r.shipping_fee) + num(r.tax_amount) + num(r.other_charges), 0));
  const orderedUnits = lines.reduce((s, l) => s + num(l.quantity), 0);
  const receivedUnits = lines.reduce((s, l) => s + num(l.received_qty), 0);
  const outstanding = isReceivable(po.status)
    ? round2(lines.reduce((s, l) => s + remainingQty(l) * num(l.unit_cost), 0) + Math.max(0, estimatedCharges(po) - actualCharges))
    : 0;
  const priceVariance = round2(lines.reduce((s, l) => s + num(l.received_cost) - num(l.received_qty) * num(l.unit_cost), 0));
  return {
    estimated,
    receivedValue,
    actualCharges,
    actual: round2(receivedValue + actualCharges),
    outstanding,
    priceVariance,
    orderedUnits,
    receivedUnits,
    progress: orderedUnits > 0 ? Math.min(1, receivedUnits / orderedUnits) : 0,
  };
};

export interface PoViewer {
  userId: string | null | undefined;
  isManagement: boolean;
  hasInventoryAccess: boolean;
}

/** What the person can do with this PO (the database checks the same rules). */
export const poActions = (po: Pick<PurchaseOrder, "status" | "created_by" | "purchase_order_lines">, v: PoViewer) => {
  const received = (po.purchase_order_lines ?? []).reduce((s, l) => s + num(l.received_qty), 0);
  const pending = po.status === "Pending Approval";
  const own = !!v.userId && po.created_by === v.userId;
  return {
    edit: v.hasInventoryAccess && po.status === "Draft",
    submit: v.hasInventoryAccess && po.status === "Draft",
    approve: v.isManagement && pending && !own,
    /** A manager looking at their own PO: someone else approves it. */
    approveOwn: v.isManagement && pending && own,
    sendBack: pending && (v.isManagement || (own && v.hasInventoryAccess)),
    receive: v.hasInventoryAccess && isReceivable(po.status),
    close: v.hasInventoryAccess && isReceivable(po.status) && received > 0,
    cancel: v.hasInventoryAccess && ["Draft", "Pending Approval", "Ordered"].includes(po.status) && received === 0,
    updateDetails: v.hasInventoryAccess && ["Pending Approval", "Ordered", "Partially Completed"].includes(po.status),
  };
};

export interface DraftLineInput {
  part_id: string | null;
  part_name: string;
  quantity: string | number;
  unit_cost: string | number;
}

const isWholeAtLeastOne = (v: string | number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1;
};

/** First problem with a draft, or null when it can be saved. */
export const validateDraft = (supplierName: string, lines: DraftLineInput[]): string | null => {
  if (!supplierName.trim()) return "Pick or add the supplier.";
  const filled = lines.filter((l) => l.part_name.trim() || l.part_id);
  if (filled.length === 0) return "Add at least one part.";
  const seen = new Set<string>();
  for (let i = 0; i < filled.length; i++) {
    const l = filled[i];
    const row = `Row ${i + 1}`;
    if (!l.part_name.trim()) return `${row}: add the part name.`;
    if (!isWholeAtLeastOne(l.quantity)) return `${row}: the quantity must be a whole number, at least 1.`;
    if (String(l.unit_cost).trim() !== "" && !(Number(l.unit_cost) >= 0)) return `${row}: the unit cost can't be negative.`;
    if (l.part_id) {
      const k = l.part_id.trim().toLowerCase();
      if (seen.has(k)) return `${row}: ${l.part_id} is already on this purchase order.`;
      seen.add(k);
    }
  }
  return null;
};

export interface ReceiptInput {
  line: Pick<PoLine, "part_name" | "quantity" | "received_qty">;
  quantity: string | number;
  unitCost: string | number;
}

/** First problem with a delivery, or null when it can be received. */
export const validateReceipt = (items: ReceiptInput[]): string | null => {
  let any = false;
  for (const it of items) {
    const raw = String(it.quantity).trim();
    if (raw === "" || Number(raw) === 0) continue;
    const q = Number(raw);
    if (!Number.isInteger(q) || q < 0) return `${it.line.part_name}: enter a whole number.`;
    const left = remainingQty(it.line);
    if (q > left) return `${it.line.part_name}: only ${left} more can be received.`;
    if (String(it.unitCost).trim() !== "" && !(Number(it.unitCost) >= 0)) return `${it.line.part_name}: the unit cost can't be negative.`;
    any = true;
  }
  return any ? null : "Enter how many arrived for at least one item.";
};

export interface PricePoint {
  partId: string;
  unitCost: number;
  quantity: number;
  receivedAt: string;
  supplier: string;
  poNumber: string;
}

/** Prices actually paid per part (from deliveries), newest first. Keyed by lower-case SKU. */
export const priceHistory = (pos: PurchaseOrder[]): Map<string, PricePoint[]> => {
  const out = new Map<string, PricePoint[]>();
  pos.forEach((po) => {
    (po.purchase_order_receipts ?? []).forEach((r) => {
      (r.purchase_order_receipt_lines ?? []).forEach((rl) => {
        if (!rl.part_id) return;
        const key = rl.part_id.toLowerCase();
        const list = out.get(key) ?? [];
        list.push({ partId: rl.part_id, unitCost: num(rl.unit_cost), quantity: num(rl.quantity), receivedAt: r.received_at, supplier: po.supplier_name, poNumber: po.po_number });
        out.set(key, list);
      });
    });
  });
  out.forEach((list) => list.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)));
  return out;
};

export interface OnOrder {
  quantity: number;
  pos: { id: string; po_number: string; remaining: number }[];
}

/** Units still expected per part on ordered POs. Keyed by lower-case SKU. */
export const onOrderByPart = (pos: PurchaseOrder[]): Map<string, OnOrder> => {
  const out = new Map<string, OnOrder>();
  pos.forEach((po) => {
    if (!isReceivable(po.status)) return;
    (po.purchase_order_lines ?? []).forEach((l) => {
      const left = remainingQty(l);
      if (!l.part_id || left <= 0) return;
      const key = l.part_id.toLowerCase();
      const o = out.get(key) ?? { quantity: 0, pos: [] };
      o.quantity += left;
      o.pos.push({ id: po.id, po_number: po.po_number, remaining: left });
      out.set(key, o);
    });
  });
  return out;
};

export const matchesPoSearch = (po: PurchaseOrder, query: string): boolean => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    po.po_number,
    po.supplier_name,
    po.notes,
    po.internal_notes,
    po.created_by_name,
    ...(po.purchase_order_lines ?? []).flatMap((l) => [l.part_name, l.part_id]),
    ...(po.purchase_order_receipts ?? []).map((r) => r.reference),
  ];
  return hay.some((v) => String(v ?? "").toLowerCase().includes(q));
};

export interface PrefillItem {
  /** Empty for a part that isn't in the parts list yet. */
  partId: string | null;
  partName: string;
  quantity: number;
  unitCost?: number;
}

/** Draft rows from order suggestions (Reports) or parts tickets are waiting for. */
export const prefillLines = (items: PrefillItem[]) =>
  items
    .filter((i) => i.quantity > 0)
    .map((i) => ({ part_id: i.partId || null, part_name: i.partName, quantity: String(Math.ceil(i.quantity)), unit_cost: i.unitCost ? String(i.unitCost) : "" }));
