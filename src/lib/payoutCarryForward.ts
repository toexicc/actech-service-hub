import { displayDate } from "./timezone";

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

/** Paid corrections stay in their original cutoff; unclaimed older tickets carry forward. */
export const belongsToPayoutCutoff = (
  serviceId: string,
  completedAt: string | undefined,
  start: string,
  end: string,
  periods: TicketPayoutPeriod[],
) => {
  const paid = ticketPaidPeriod(periods, serviceId);
  if (paid) return paid.start === start && paid.end === end;
  const day = completionDay(completedAt);
  return !!day && day <= end;
};

export const isCarriedTicket = (completedAt: string | undefined, start: string) => {
  const day = completionDay(completedAt);
  return !!day && day < start;
};