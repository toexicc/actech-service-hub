import { describe, expect, it } from "vitest";
import {
  belongsToPayoutCutoff,
  CARRY_FORWARD_START_DATE,
  completionDay,
  isCarriedTicket,
  ticketPaidPeriod,
  type TicketPayoutPeriod,
} from "./payoutCarryForward";

const firstHalfNov: TicketPayoutPeriod = {
  staffName: "Technician A", start: "2026-11-01", end: "2026-11-15", label: "15th Salary - November 2026",
  allocations: [{ serviceId: "PAID", amount: 500 }],
};
const eligible = (id: string, date: string, periods: TicketPayoutPeriod[] = [firstHalfNov]) =>
  belongsToPayoutCutoff(id, date, "2026-11-16", "2026-11-30", periods);

describe("automatic payout carry-forward", () => {
  it("carries a November 1-15 ticket skipped in the completed allocation into November 16-30", () => {
    expect(eligible("SKIPPED", "2026-11-10T04:00:00Z")).toBe(true);
    expect(ticketPaidPeriod([firstHalfNov], "SKIPPED")).toBeNull();
  });
  it("disregards pre-November 2026 tickets for carry-forward", () => {
    expect(CARRY_FORWARD_START_DATE).toBe("2026-11-01");
    expect(eligible("OCT_LAST_DAY", "2026-10-31T15:59:59Z", [])).toBe(false);
    expect(eligible("SEP_TICKET", "2026-09-20T04:00:00Z", [])).toBe(false);
    expect(eligible("NOV_FIRST_DAY", "2026-10-31T16:00:00Z", [])).toBe(true);
  });
  it("still shows October tickets when viewing an October cutoff directly", () => {
    expect(belongsToPayoutCutoff("OCT_IN_RANGE", "2026-10-20T04:00:00Z", "2026-10-16", "2026-10-31", [])).toBe(true);
    expect(belongsToPayoutCutoff("SEP_OLD", "2026-09-20T04:00:00Z", "2026-10-16", "2026-10-31", [])).toBe(false);
  });
  it("never pays a ticket again after its carry-forward payout", () => {
    const endOfNov = { ...firstHalfNov, start: "2026-11-16", end: "2026-11-30", allocations: [{ serviceId: "SKIPPED", amount: 750 }] };
    expect(belongsToPayoutCutoff("SKIPPED", "2026-11-10T04:00:00Z", "2026-12-01", "2026-12-15", [endOfNov])).toBe(false);
  });
  it("keeps already paid shared-service corrections in the original cutoff", () => {
    expect(eligible("PAID", "2026-11-10T04:00:00Z")).toBe(false);
    expect(belongsToPayoutCutoff("PAID", "2026-11-10T04:00:00Z", firstHalfNov.start, firstHalfNov.end, [firstHalfNov])).toBe(true);
  });
  it("includes this cutoff's tickets but excludes later completions", () => {
    expect(eligible("CURRENT", "2026-11-30T15:59:59Z")).toBe(true);
    expect(eligible("FUTURE", "2026-11-30T16:00:00Z")).toBe(false);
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
    expect(eligible("PAID", "2026-11-10T04:00:00Z", [])).toBe(true);
  });
  it("excludes unpaid prior-cutoff tickets when includePrior is off while keeping already-paid tickets anchored", () => {
    expect(belongsToPayoutCutoff("SKIPPED", "2026-11-10T04:00:00Z", "2026-11-16", "2026-11-30", [firstHalfNov], false)).toBe(false);
    expect(belongsToPayoutCutoff("CURRENT", "2026-11-20T04:00:00Z", "2026-11-16", "2026-11-30", [firstHalfNov], false)).toBe(true);
    const paidWithCarry: TicketPayoutPeriod = {
      staffName: "Technician A", start: "2026-11-16", end: "2026-11-30", label: "End of Month Salary - November 2026",
      allocations: [{ serviceId: "PAID_CARRIED", amount: 500 }],
    };
    expect(belongsToPayoutCutoff("PAID_CARRIED", "2026-11-10T04:00:00Z", "2026-11-16", "2026-11-30", [paidWithCarry], false)).toBe(true);
  });
});