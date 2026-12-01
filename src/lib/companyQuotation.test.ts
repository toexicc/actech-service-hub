import { describe, it, expect } from "vitest";
import { quoteTotals, nextQuotationNo, lineFromService, conformeName, type QuoteLine } from "./companyQuotation";

const line = (costs: number[], qty = 1): QuoteLine => ({
  serviceId: "X", serial: "", model: "", issue: "", partsRequested: "", notes: "", quantity: qty,
  solutions: costs.map((c) => ({ name: "p", cost: c })),
});

describe("company quotation totals", () => {
  it("matches the Service Page (VAT-exclusive): 7,500 minus 750 discount plus 12% VAT = 7,560", () => {
    const t = quoteTotals({ lines: [line([3000, 3000, 1500])], discount: 750, vatIncluded: true });
    expect(t.gross).toBe(7500);
    expect(t.discount).toBe(750);
    expect(t.subTotal).toBe(6750);
    expect(t.vat).toBe(810);
    expect(t.finalAmount).toBe(7560);
  });
  it("adds 12% VAT on top of subtotal with no discount", () => {
    const t = quoteTotals({ lines: [line([5850, 3500])], discount: 0, vatIncluded: true });
    expect(t.subTotal).toBe(9350);
    expect(t.vat).toBe(1122);
    expect(t.finalAmount).toBe(10472);
  });
  it("applies discount before VAT split and multiplies quantity", () => {
    const t = quoteTotals({ lines: [line([2900], 2)], discount: 800, vatIncluded: false });
    expect(t.subTotal).toBe(5000);
    expect(t.finalAmount).toBe(5000);
    expect(t.vat).toBe(0);
  });
  it("numbers quotations per day", () => {
    expect(nextQuotationNo(new Date(2026, 10, 18), 2)).toBe("CQ-261118-003");
  });
  it("prefills from selected breakdown rows", () => {
    const l = lineFromService({ service_id: "AC1", quoted_breakdown: [
      { name: "LCD Replacement", cost: 5850, selected: true },
      { name: "Keyboard", cost: 2900, selected: false },
    ], diagnosis_warranty: "LCD Replacement - 45 Days" });
    expect(l.solutions).toEqual([{ name: "LCD Replacement", cost: 5850, warranty: "45 Days" }]);
  });
});

describe("Conforme name", () => {
  it("uses the representative saved on the quotation", () => {
    expect(conformeName({ representative: "Mr. Anton Khodyakov", customerName: "SOC 8" }, "Someone Else")).toBe("Mr. Anton Khodyakov");
  });
  it("falls back to the company's registered representative for older quotations", () => {
    expect(conformeName({ customerName: "SOC 8" }, " Ms. Rep ")).toBe("Ms. Rep");
    expect(conformeName({ representative: "  ", customerName: "SOC 8" }, "Ms. Rep")).toBe("Ms. Rep");
  });
  it("then the customer name, else blank for handwriting", () => {
    expect(conformeName({ customerName: "SOC 8" }, null)).toBe("SOC 8");
    expect(conformeName({ customerName: "" })).toBe("");
  });
});
