import { describe, expect, it } from "vitest";
import {
  buildReleaseActivityLog,
  computeTicketReleaseBalance,
  formatReleasePeso,
} from "./releasePaymentCheck";

describe("computeTicketReleaseBalance", () => {
  it("flags an unpaid ticket when final cost exceeds initial payment plus POS payments", () => {
    const res = computeTicketReleaseBalance(
      { finalCost: 6500, serviceCost: 6500, initialPayment: 1000 },
      1000,
    );
    expect(res).toEqual({ total: 6500, paid: 2000, balance: 4500, isUnpaid: true });
  });

  it("marks a fully paid ticket as not unpaid", () => {
    const res = computeTicketReleaseBalance(
      { finalCost: 3500, initialPayment: 500 },
      3000,
    );
    expect(res).toEqual({ total: 3500, paid: 3500, balance: 0, isUnpaid: false });
  });

  it("treats overpaid and zero-cost tickets as not unpaid", () => {
    expect(computeTicketReleaseBalance({ finalCost: 1000 }, 1200).isUnpaid).toBe(false);
    expect(computeTicketReleaseBalance({ finalCost: 0, serviceCost: 0 }, 0).isUnpaid).toBe(false);
  });

  it("derives final cost from service cost, discount, rush fee, and VAT when final_cost is absent", () => {
    const res = computeTicketReleaseBalance(
      {
        finalCost: 0,
        serviceCost: 2000,
        discount: 200,
        rushFee: true, // +10% of 1800 = 180 -> 1980
        vatRequested: true, // +12% of 1980 = 237.6 -> 2217.6
        initialPayment: 500,
      },
      0,
    );
    expect(res.total).toBe(2217.6);
    expect(res.paid).toBe(500);
    expect(res.balance).toBe(1717.6);
    expect(res.isUnpaid).toBe(true);
  });
});

describe("buildReleaseActivityLog", () => {
  const baseParams = {
    queueCode: "R-014",
    clientName: "Juan Dela Cruz",
    adminReps: "Romar Badilles",
    technicians: "Francis Abesa",
    receivingStaff: "Joddie",
    releasedFrom: "Romar Badilles",
    deliveryOption: "AC Tech Delivery - Harly",
    releasedBy: "Romar Badilles",
    confirmedByLabel: "Romar Badilles (romar@actech.ph · admin)",
    receivedBy: "Maria Dela Cruz",
    notes: "Charger included",
  };

  it("logs unpaid override details and confirmer when released with a balance", () => {
    const log = buildReleaseActivityLog({
      ...baseParams,
      payment: { total: 4500, paid: 1000, balance: 3500, isUnpaid: true },
    });
    expect(log.action).toBe(
      `Device released with unpaid balance (${formatReleasePeso(3500)}) — queue R-014`,
    );
    expect(log.details.unpaid_release).toBe(true);
    expect(log.details.balance_at_release).toBe("₱3,500.00");
    expect(log.details.total_cost).toBe("₱4,500.00");
    expect(log.details.amount_paid).toBe("₱1,000.00");
    expect(log.details.confirmed_by).toBe("Romar Badilles (romar@actech.ph · admin)");
    expect(log.details.received_by).toBe("Maria Dela Cruz");
  });

  it("omits unpaid fields on a standard paid manual release", () => {
    const log = buildReleaseActivityLog({
      ...baseParams,
      queueCode: null,
      payment: { total: 4500, paid: 4500, balance: 0, isUnpaid: false },
    });
    expect(log.action).toBe("Device released to client (manual release)");
    expect(log.details.unpaid_release).toBeUndefined();
    expect(log.details.confirmed_by).toBeUndefined();
    expect(log.details.manual_release).toBe(true);
  });
});