import { describe, it, expect } from "vitest";
import {
  formatPoDate,
  isLate,
  isReceivable,
  newReceiptKey,
  poStatusTone,
  receiptTotal,
  lineTotal,
  matchesPoSearch,
  onOrderByPart,
  poActions,
  poCosts,
  prefillLines,
  priceHistory,
  remainingQty,
  validateDraft,
  validateReceipt,
  type PurchaseOrder,
} from "./purchaseOrders";

const po = (p: Partial<PurchaseOrder> = {}): PurchaseOrder =>
  ({
    id: "po1", po_number: "PO-261208-001", status: "Ordered", supplier_id: null, supplier_name: "QQ Parts",
    supplier_contact: null, supplier_phone: null, supplier_email: null, supplier_address: null,
    order_date: "2026-12-08", expected_date: null, ship_to: null, requisitioner: null, ship_via: null, fob: null, shipping_terms: null,
    shipping_fee: 150, tax_amount: 0, other_charges: 50, notes: null, internal_notes: null,
    created_by: "u1", created_by_name: "Kenneth", created_at: "2026-12-08T01:00:00Z", updated_at: "2026-12-08T01:00:00Z",
    submitted_at: null, submitted_by_name: null, approved_at: null, approved_by: null, approved_by_name: null, completed_at: null,
    closed_at: null, closed_by_name: null, close_reason: null, cancelled_at: null, cancelled_by_name: null, cancel_reason: null,
    purchase_order_lines: [
      { id: "l1", part_id: "BAT-1", part_name: "Battery", quantity: 3, unit_cost: 250, received_qty: 2, received_cost: 480 },
      { id: "l2", part_id: "LCD-1", part_name: "LCD", quantity: 2, unit_cost: 1000, received_qty: 0, received_cost: 0 },
    ],
    purchase_order_receipts: [
      {
        id: "r1", po_id: "po1", received_at: "2026-12-09T02:00:00Z", received_by_name: "Kenneth", reference: "DR-1001",
        shipping_fee: 150, tax_amount: 0, other_charges: 0, notes: null,
        purchase_order_receipt_lines: [{ id: "rl1", receipt_id: "r1", line_id: "l1", part_id: "BAT-1", quantity: 2, unit_cost: 240 }],
      },
    ],
    ...p,
  }) as PurchaseOrder;

describe("purchase order costs", () => {
  it("works out estimated, actual, outstanding and the price difference", () => {
    const c = poCosts(po());
    expect(c.estimated).toBe(2950); // 750 + 2000 + 150 + 50
    expect(c.receivedValue).toBe(480);
    expect(c.actualCharges).toBe(150);
    expect(c.actual).toBe(630);
    expect(c.outstanding).toBe(2300); // 1 battery + 2 LCDs + 50 charges not billed yet
    expect(c.priceVariance).toBe(-20); // paid 10 less on each of 2 batteries
    expect(c.receivedUnits).toBe(2);
    expect(c.orderedUnits).toBe(5);
    expect(Math.round(c.progress * 100)).toBe(40);
  });

  it("owes nothing more once closed or completed", () => {
    expect(poCosts(po({ status: "Closed" })).outstanding).toBe(0);
    expect(poCosts(po({ status: "Draft" })).outstanding).toBe(0);
  });

  it("counts what's left per line", () => {
    expect(remainingQty({ quantity: 3, received_qty: 2 })).toBe(1);
    expect(remainingQty({ quantity: 3, received_qty: 5 })).toBe(0);
    expect(lineTotal({ quantity: 3, unit_cost: 249.99 })).toBe(749.97);
    expect(isReceivable("Partially Completed")).toBe(true);
    expect(isReceivable("Pending Approval")).toBe(false);
  });
});

describe("who can do what", () => {
  const manager = { userId: "u2", isManagement: true, hasInventoryAccess: true };
  const creator = { userId: "u1", isManagement: true, hasInventoryAccess: true };
  const admin = { userId: "u9", isManagement: false, hasInventoryAccess: false };

  it("needs another manager to approve", () => {
    expect(poActions(po({ status: "Pending Approval" }), manager).approve).toBe(true);
    const own = poActions(po({ status: "Pending Approval" }), creator);
    expect(own.approve).toBe(false);
    expect(own.approveOwn).toBe(true);
    expect(own.sendBack).toBe(true);
  });

  it("receives, closes and cancels at the right times", () => {
    const a = poActions(po(), manager);
    expect(a.receive).toBe(true);
    expect(a.close).toBe(true); // something has arrived
    expect(a.cancel).toBe(false); // so it can't be cancelled
    const nothing = poActions(po({ purchase_order_lines: [{ part_id: "X", part_name: "X", quantity: 1, unit_cost: 1, received_qty: 0 }] }), manager);
    expect(nothing.close).toBe(false);
    expect(nothing.cancel).toBe(true);
    expect(poActions(po({ status: "Draft" }), manager).edit).toBe(true);
  });

  it("lets admins look but not change anything", () => {
    const a = poActions(po({ status: "Pending Approval" }), admin);
    expect(Object.values(a).some(Boolean)).toBe(false);
  });
});

describe("checks before saving", () => {
  it("validates a draft", () => {
    expect(/supplier/.test(validateDraft("", [{ part_id: null, part_name: "X", quantity: 1, unit_cost: 1 }]) ?? "")).toBe(true);
    expect(/at least one part/.test(validateDraft("QQ", [{ part_id: null, part_name: "", quantity: "", unit_cost: "" }]) ?? "")).toBe(true);
    expect(/whole number/.test(validateDraft("QQ", [{ part_id: null, part_name: "X", quantity: "1.5", unit_cost: 1 }]) ?? "")).toBe(true);
    expect(/negative/.test(validateDraft("QQ", [{ part_id: null, part_name: "X", quantity: 2, unit_cost: -1 }]) ?? "")).toBe(true);
    const dup = validateDraft("QQ", [
      { part_id: "BAT-1", part_name: "Battery", quantity: 1, unit_cost: 1 },
      { part_id: "bat-1", part_name: "Battery", quantity: 1, unit_cost: 1 },
    ]);
    expect(/already on this purchase order/.test(dup ?? "")).toBe(true);
    expect(validateDraft("QQ", [{ part_id: "BAT-1", part_name: "Battery", quantity: 3, unit_cost: "" }])).toBeNull();
  });

  it("validates a delivery", () => {
    const line = { part_name: "Battery", quantity: 3, received_qty: 2 };
    expect(/at least one item/.test(validateReceipt([{ line, quantity: "", unitCost: "" }]) ?? "")).toBe(true);
    expect(/only 1 more/.test(validateReceipt([{ line, quantity: 2, unitCost: 250 }]) ?? "")).toBe(true);
    expect(/negative/.test(validateReceipt([{ line, quantity: 1, unitCost: -5 }]) ?? "")).toBe(true);
    expect(validateReceipt([{ line, quantity: 1, unitCost: 250 }])).toBeNull();
  });
});

describe("history and lookups", () => {
  it("keeps the prices paid, newest first", () => {
    const older = po({ id: "po0", po_number: "PO-261101-001", supplier_name: "Old Supplier", purchase_order_receipts: [
      { id: "r0", po_id: "po0", received_at: "2026-11-01T02:00:00Z", received_by_name: null, reference: null, shipping_fee: 0, tax_amount: 0, other_charges: 0, notes: null,
        purchase_order_receipt_lines: [{ id: "x", receipt_id: "r0", line_id: "l1", part_id: "BAT-1", quantity: 5, unit_cost: 260 }] },
    ] });
    const h = priceHistory([older, po()]).get("bat-1")!;
    expect(h.map((p) => p.unitCost)).toEqual([240, 260]);
    expect(h[1].supplier).toBe("Old Supplier");
  });

  it("knows what's still on order per part", () => {
    const m = onOrderByPart([po(), po({ id: "po3", po_number: "PO-3", status: "Completed" })]);
    expect(m.get("bat-1")).toEqual({ quantity: 1, pos: [{ id: "po1", po_number: "PO-261208-001", remaining: 1 }] });
    expect(m.get("lcd-1")!.quantity).toBe(2);
  });

  it("searches by PO number, supplier, part and delivery reference", () => {
    expect(matchesPoSearch(po(), "qq")).toBe(true);
    expect(matchesPoSearch(po(), "lcd-1")).toBe(true);
    expect(matchesPoSearch(po(), "dr-1001")).toBe(true);
    expect(matchesPoSearch(po(), "samsung")).toBe(false);
  });

  it("pre-fills rows from order suggestions", () => {
    expect(prefillLines([{ partId: "A", partName: "A part", quantity: 4.2, unitCost: 120 }, { partId: "B", partName: "B", quantity: 0 }])).toEqual([
      { part_id: "A", part_name: "A part", quantity: "5", unit_cost: "120" },
    ]);
  });
});

describe("display helpers", () => {
  it("reads plain dates without shifting a day", () => {
    expect(formatPoDate("2026-12-08")).toBe("Dec 8, 2026");
    expect(formatPoDate("2027-01-31T00:00:00Z")).toBe("Jan 31, 2027");
    expect(formatPoDate(null)).toBe("");
  });

  it("flags open orders past their expected date", () => {
    expect(isLate({ status: "Ordered", expected_date: "2026-12-07" }, "2026-12-08")).toBe(true);
    expect(isLate({ status: "Ordered", expected_date: "2026-12-08" }, "2026-12-08")).toBe(false);
    expect(isLate({ status: "Completed", expected_date: "2026-12-01" }, "2026-12-08")).toBe(false);
    expect(isLate({ status: "Partially Completed", expected_date: null }, "2026-12-08")).toBe(false);
  });

  it("gives each status its colour group", () => {
    expect(poStatusTone("Pending Approval")).toBe("pending");
    expect(poStatusTone("Partially Completed")).toBe("partial");
    expect(poStatusTone("Draft")).toBe("draft");
  });

  it("totals a delivery and makes a new key each time", () => {
    const r = po().purchase_order_receipts![0];
    expect(receiptTotal(r)).toBe(630);
    const a = newReceiptKey();
    expect(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a)).toBe(true);
    expect(a === newReceiptKey()).toBe(false);
    // Older browsers without crypto.randomUUID still get a UUID.
    const saved = (globalThis as any).crypto;
    try {
      Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true, writable: true });
      expect(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(newReceiptKey())).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "crypto", { value: saved, configurable: true, writable: true });
    }
  });
});
