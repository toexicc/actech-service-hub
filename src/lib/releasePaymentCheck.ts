import { derivePaymentTotals, type PaymentTotals } from "@/hooks/useServicePayments";
import {
  computeFinalCost,
  effectiveDiscount,
  lineEffectiveCost,
  normalizeQuotedBreakdown,
} from "@/lib/serviceApproval";

export interface TicketPricingInput {
  finalCost?: number | null;
  serviceCost?: number | null;
  discount?: number | null;
  initialPayment?: number | null;
  vatRequested?: boolean | null;
  rushFee?: boolean | null;
  quotedBreakdown?: unknown;
}

export interface ReleasePaymentSummary extends PaymentTotals {
  isUnpaid: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const formatReleasePeso = (amount: number): string =>
  `₱${(Number(amount) || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/**
 * Computes the ticket's live payable total, amount paid, and remaining balance
 * using the same pricing rules as Manage Client and POS document generation.
 */
export const computeTicketReleaseBalance = (
  pricing: TicketPricingInput | null | undefined,
  transactionsPaid: number,
): ReleasePaymentSummary => {
  if (!pricing) {
    return { total: 0, paid: 0, balance: 0, isUnpaid: false };
  }
  const lines = normalizeQuotedBreakdown(pricing.quotedBreakdown);
  const selectedSubtotal = lines
    .filter((l) => l.selected)
    .reduce((sum, l) => sum + lineEffectiveCost(l), 0);
  const serviceCost = Number(pricing.serviceCost ?? 0) || selectedSubtotal;
  const discount = effectiveDiscount(lines, Number(pricing.discount ?? 0) || 0);
  const storedFinal = Number(pricing.finalCost ?? 0) || 0;
  const finalCost =
    storedFinal > 0
      ? storedFinal
      : computeFinalCost(serviceCost, discount, !!pricing.vatRequested, !!pricing.rushFee);

  const totals = derivePaymentTotals(
    finalCost,
    Number(pricing.initialPayment ?? 0) || 0,
    Number(transactionsPaid) || 0,
  );
  const balance = round2(totals.balance);

  return {
    total: round2(totals.total),
    paid: round2(totals.paid),
    balance,
    isUnpaid: balance > 0,
  };
};

export interface ReleaseLogParams {
  queueCode: string | null;
  clientName: string;
  adminReps: string;
  technicians: string;
  receivingStaff: string;
  releasedFrom: string;
  releasedFromSecondary?: string;
  deliveryOption: string;
  releasedBy: string;
  confirmedByLabel: string;
  receivedBy: string;
  notes: string;
  payment: ReleasePaymentSummary;
}

/**
 * Builds the activity timeline action text and flat audit details for a device
 * release. Flat primitives are used so ActivityTimeline renders every field cleanly.
 */
export const buildReleaseActivityLog = (
  params: ReleaseLogParams,
): { action: string; details: Record<string, string | number | boolean | null> } => {
  const sourceLabel = params.queueCode
    ? `queue ${params.queueCode}`
    : "manual release";

  const action = params.payment.isUnpaid
    ? `Device released with unpaid balance (${formatReleasePeso(params.payment.balance)}) — ${sourceLabel}`
    : `Device released to client (${sourceLabel})`;

  const resolvedFrom =
    params.releasedFrom === params.deliveryOption && params.releasedFromSecondary
      ? `${params.deliveryOption} (via ${params.releasedFromSecondary})`
      : params.releasedFrom;

  const details: Record<string, string | number | boolean | null> = {
    queue_code: params.queueCode,
    manual_release: !params.queueCode,
    client_name: params.clientName,
    assigned_admin: params.adminReps || null,
    assigned_technician: params.technicians || null,
    handling_staff: params.receivingStaff || null,
    released_from: resolvedFrom,
    released_by: params.releasedBy,
    received_by: params.receivedBy.trim() || params.clientName,
    release_notes: params.notes.trim() || null,
  };

  if (params.payment.isUnpaid) {
    details.unpaid_release = true;
    details.balance_at_release = formatReleasePeso(params.payment.balance);
    details.total_cost = formatReleasePeso(params.payment.total);
    details.amount_paid = formatReleasePeso(params.payment.paid);
    details.confirmed_by = params.confirmedByLabel;
  }

  return { action, details };
};