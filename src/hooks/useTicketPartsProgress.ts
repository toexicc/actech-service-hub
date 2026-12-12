import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
/** Small read scoped to the visible ticket; never reloads the technician's unsaved report or diagnosis. */
export function useTicketPartsProgress(serviceId: string, active: boolean) {
 return useQuery({
   queryKey: ["ticket-parts-progress",serviceId], enabled: !!serviceId && active,
   staleTime: 0, refetchInterval: active ? 15_000 : false, refetchOnWindowFocus: true,
   queryFn: async () => {
     const [ticket, requests] = await Promise.all([
       supabase.from("services").select("waiting_for_parts,parts_ordered").eq("service_id",serviceId).maybeSingle(),
       supabase.from("part_requests").select("id").eq("service_id",serviceId).eq("kind","request").limit(1),
     ]);
     if (ticket.error) throw ticket.error;
     if (requests.error) throw requests.error;
     if (!ticket.data) return null;
     return {managed: !!requests.data?.length, waitingForParts:ticket.data.waiting_for_parts,partsOrdered:ticket.data.parts_ordered};
   },
 });
}
