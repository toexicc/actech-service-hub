import { describe, expect, it } from "vitest";
import { belongsToPayoutCutoff, completionDay, isCarriedTicket, ticketPaidPeriod, type TicketPayoutPeriod } from "./payoutCarryForward";

const october: TicketPayoutPeriod = {
  staffName: "Technician A", start: "2026-10-16", end: "2026-10-31", label: "October payout",
  allocations: [{ serviceId: "PAID", amount: 500 }],
};
const eligible = (id: string, date: string, periods: TicketPayoutPeriod[] = [october]) =>
  belongsToPayoutCutoff(id, date, "2026-11-01", "2026-11-15", periods);

describe("automatic payout carry-forward", () => {
  it("carries an October ticket skipped in the completed October allocation into November", () => {
    expect(eligible("SKIPPED", "2026-10-20T04:00:00Z")).toBe(true);
    expect(ticketPaidPeriod([october], "SKIPPED")).toBeNull();
  });
  it("carries older allocated but never disbursed tickets", () => {
    expect(eligible("ALLOCATED_UNPAID", "2026-09-20T04:00:00Z")).toBe(true);
  });
  it("never pays a ticket again after its carry-forward payout", () => {
    const november = { ...october, start: "2026-11-01", end: "2026-11-15", allocations: [{ serviceId: "SKIPPED", amount: 750 }] };
    expect(belongsToPayoutCutoff("SKIPPED", "2026-10-20T04:00:00Z", "2026-11-16", "2026-11-30", [november])).toBe(false);
  });
  it("keeps already paid shared-service corrections in the original cutoff", () => {
    expect(eligible("PAID", "2026-10-20T04:00:00Z")).toBe(false);
    expect(belongsToPayoutCutoff("PAID", "2026-10-20T04:00:00Z", october.start, october.end, [october])).toBe(true);
  });
  it("includes this cutoff's tickets but excludes later completions", () => {
    expect(eligible("CURRENT", "2026-11-15T15:59:59Z")).toBe(true);
    expect(eligible("FUTURE", "2026-11-15T16:00:00Z")).toBe(false);
  });
  it("uses Manila completion days across UTC midnight", () => {
    expect(completionDay("2026-10-31T16:30:00Z")).toBe("2026-11-01");
    expect(isCarriedTicket("2026-10-31T16:30:00Z", "2026-11-01")).toBe(false);
    expect(isCarriedTicket("2026-10-31T15:59:59Z", "2026-11-01")).toBe(true);
  });
  it("does not classify missing or invalid completion dates", () => {
    expect(eligible("MISSING", "")).toBe(false);
    expect(eligible("INVALID", "invalid")).toBe(false);
  });
  it("voiding a payout restores carry-forward eligibility", () => {
    expect(eligible("PAID", "2026-10-20T04:00:00Z", [])).toBe(true);
  });
});