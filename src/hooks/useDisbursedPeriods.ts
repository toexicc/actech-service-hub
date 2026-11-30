import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ticketPaidPeriod, type TicketPayoutPeriod } from "@/lib/payoutCarryForward";
import { fetchPayoutPages } from "@/lib/fetchPayoutPages";

export type DisbursedPeriod = TicketPayoutPeriod;

/**
 * Cut-offs already paid out. Allocations for tickets inside a paid cut-off are
 * frozen so a later edit cannot silently change a payout that already went out.
 */
export const useDisbursedPeriods = () =>
  useQuery({
    queryKey: ["disbursedPeriods"],
    queryFn: async (): Promise<DisbursedPeriod[]> => {
      const data = await fetchPayoutPages<any>(() => supabase
        .from("salary_disbursements")
        .select("staff_name, period_start, period_end, period_label, service_allocations")
        .eq("status", "Disbursed")
        .order("period_end", { ascending: false })
        .order("id"));
      return (data ?? []).map((r: any) => ({
        staffName: r.staff_name ?? "",
        start: r.period_start ?? "",
        end: r.period_end ?? "",
        label: r.period_label ?? "",
        allocations: r.service_allocations ?? [],
      }));
    },
    staleTime: 5 * 60 * 1000,
  });

export const findPaidOutPeriod = ticketPaidPeriod;
