import { displayDate } from "./timezone";

/** Earliest Manila completion date eligible for undisbursed carry-forward. */
export const CARRY_FORWARD_START_DATE = "2026-11-01";

export interface PayoutAllocation {
  serviceId: string;
  amount: number;
}

export interface TicketPayoutPeriod {
  staffName: string;
  start: string;
  end: string;
  label: string;
  allocations: PayoutAllocation[];
}

export const completionDay = (value?: string) => {
  if (!value) return "";
  const day = displayDate(value, "yyyy-MM-dd");
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
};

/** Ticket membership, not completion-date overlap, proves a payout. */
export const ticketPaidPeriod = (periods: TicketPayoutPeriod[], serviceId: string) =>
  periods.find((p) => p.allocations.some((a) => a.serviceId === serviceId)) ?? null;

/** Paid corrections stay in their original cutoff; unclaimed tickets from CARRY_FORWARD_START_DATE onward carry forward. */
export const belongsToPayoutCutoff = (
  serviceId: string,
  completedAt: string | undefined,
  start: string,
  end: string,
  periods: TicketPayoutPeriod[],
  includePrior = true,
) => {
  const paid = ticketPaidPeriod(periods, serviceId);
  if (paid) return paid.start === start && paid.end === end;
  const day = completionDay(completedAt);
  if (!day || day > end) return false;
  return includePrior ? (day >= start || day >= CARRY_FORWARD_START_DATE) : day >= start;
};

export const isCarriedTicket = (completedAt: string | undefined, start: string) => {
  const day = completionDay(completedAt);
  return !!day && day < start;
};