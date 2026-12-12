import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { Switch } from "@/components/ui/switch";
import { DeviceAccessoryPicker } from "@/components/DeviceAccessoryPicker";
import { useToast } from "@/hooks/use-toast";
import { useTicketPartsProgress } from "@/hooks/useTicketPartsProgress";
import { useIsTabActive } from "@/components/workbench/TabActiveContext";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { logTicketActivity } from "@/lib/activityLogger";
import { notifyOverdueTargetDateReview, notifyPartsAvailable, notifyWaitingForPartsOn } from "@/lib/serviceNotifications";

interface TicketFlagsPanelProps {
  service: any;
  /** Merge the saved values back into the page's ticket state. */
  onChange: (patch: Record<string, any>) => void;
  /** Only management may switch Waiting for Parts; admins see it read-only. */
  canToggleWaitingForParts?: boolean;
  /** Hide the Pre-Order switch (technician view). */
  showPreOrder?: boolean;
  /** Hide the Backjob switch (technician view). */
  showBackjob?: boolean;
  /** Show every manual switch read-only (technician view). */
  readOnlyToggles?: boolean;
  /** Only management may switch Ordered on or off. */
  canToggleOrdered?: boolean;
}

const actorName = () => {
  try {
    return (
      sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Staff"
    );
  } catch {
    return "Staff";
  }
};

/**
 * Request-driven Waiting for Parts and Ordered, plus manual Pre-Order and
 * Backjob flags. Shared by /manage-client and /service-update so every role sees
 * the same state.
 */
export function TicketFlagsPanel({
  service,
  onChange,
  canToggleWaitingForParts = true,
  showPreOrder = true,
  showBackjob = true,
  readOnlyToggles = false,
  canToggleOrdered = false,
}: TicketFlagsPanelProps) {
  const { toast } = useToast();
  const serviceId: string = service?.serviceId || "";
  const active = useIsTabActive();
  const qc = useQueryClient();
  const progress = useTicketPartsProgress(serviceId, active);
  const automaticParts = !!progress.data?.managed;
  const current = useRef({ service, onChange });
  current.current = { service, onChange };
  useEffect(() => {
    const p = progress.data;
    if (!p) return;
    const {service: s, onChange: update} = current.current;
    if (!!s?.waitingForParts !== p.waitingForParts || !!s?.partsOrdered !== p.partsOrdered) {
      update({waitingForParts:p.waitingForParts,partsOrdered:p.partsOrdered});
    }
  }, [progress.data, progress.dataUpdatedAt]);
  const [busyParts, setBusyParts] = useState(false);
  const [busyBackjob, setBusyBackjob] = useState(false);
  const [busyPreOrder, setBusyPreOrder] = useState(false);
  const [busyOrdered, setBusyOrdered] = useState(false);
  const [busyDeviceOut, setBusyDeviceOut] = useState(false);

  const toggleDeviceOut = async (next: boolean) => {
    if (!serviceId || busyDeviceOut) return;
    setBusyDeviceOut(true);
    try {
      // The database removes the target date while the device is out and, when it's back, sets it from the
      // time frame counted from today. Read it back so the page shows the new date straight away.
      const { data, error } = await supabase
        .from("services")
        .update({ device_out_with_client: next, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceId)
        .select("target_date, target_date_auto")
        .maybeSingle();
      if (error) throw new Error(error.message);
      const target = (data as any)?.target_date as string | null | undefined;
      onChange({
        deviceOutWithClient: next,
        targetDate: target ? format(new Date(target), "MM-dd-yyyy") : "",
        targetDateAuto: !!(data as any)?.target_date_auto,
      });
      logTicketActivity(serviceId, next ? "Device marked as out with client" : "Device back in shop");
      toast({
        title: next ? "Device marked as out with client" : "Device marked as back in shop",
        description: next
          ? "No target date while the device is out."
          : target
            ? `Target date: ${format(new Date(target), "MMM d, yyyy")} (time frame counted from today).`
            : undefined,
      });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the flag",
        variant: "destructive",
      });
    } finally {
      setBusyDeviceOut(false);
    }
  };
  const [busyAcc, setBusyAcc] = useState(false);
  const saveAccessories = async (on: boolean, list: string[]) => {
    if (!serviceId || busyAcc) return;
    setBusyAcc(true);
    try {
      const items = on ? list : [];
      const { error } = await supabase
        .from("services")
        .update({ has_device_accessory: on, device_accessories: items, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceId);
      if (error) throw new Error(error.message);
      onChange({ hasDeviceAccessory: on, deviceAccessories: items });
      logTicketActivity(serviceId, on ? `Device accessories: ${items.join(", ") || "(none selected)"}` : "Device accessory flag removed");
    } catch (e) {
      toast({ title: "Update failed", description: e instanceof Error ? e.message : "Could not save accessories", variant: "destructive" });
    } finally {
      setBusyAcc(false);
    }
  };
  const notifyInfo = {
    serviceId,
    clientName: service?.clientName || "",
    technician: service?.technician || "",
    adminRep: service?.adminRep || "",
    deviceType: service?.deviceType || "",
    device: [service?.brand, service?.model].filter(Boolean).join(" ") || service?.deviceType || "",
    targetDate: service?.targetDate || "",
  };

  const toggleWaitingForParts = async (next: boolean) => {
    if (!serviceId || busyParts || automaticParts) return;
    setBusyParts(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({ waiting_for_parts: next, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceId);
      if (error) throw new Error(error.message);
      onChange({ waitingForParts: next });
      qc.invalidateQueries({queryKey:["ticket-parts-progress",serviceId]});
      const by = actorName();
      logTicketActivity(
        serviceId,
        next ? "Waiting for Parts turned on" : "Waiting for Parts turned off",
      );
      // Ordered keeps the parts pause alive, so only the last flag to go off
      // resumes the repair, notifies staff and arms the target-date review.
      const stillPaused = !next && !!service?.partsOrdered;
      if (next) await notifyWaitingForPartsOn(notifyInfo, by, "");
      else if (!stillPaused) {
        await notifyPartsAvailable(notifyInfo, by);
        await notifyOverdueTargetDateReview(notifyInfo, "waiting for parts");
      }
      toast({
        title: next ? "Waiting for Parts" : "Waiting for Parts cleared",
        description: next
          ? "Repair paused while parts are procured. Turnaround time stops counting."
          : stillPaused
            ? "Still on hold for parts because Ordered is switched on."
            : "Repair resumed — the assigned admin and technician were notified.",
      });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the Waiting for Parts setting.",
        variant: "destructive",
      });
    } finally {
      setBusyParts(false);
    }
  };

  /** Parts already ordered — clears Waiting for Parts so the repair resumes. */
  const toggleOrdered = async (next: boolean) => {
    if (!serviceId || busyOrdered || automaticParts) return;
    setBusyOrdered(true);
    try {
      const clearWaiting = next && !!service?.waitingForParts;
      const { error } = await supabase
        .from("services")
        .update({
          parts_ordered: next,
          ...(clearWaiting ? { waiting_for_parts: false } : {}),
          last_updated: new Date().toISOString(),
        } as any)
        .eq("service_id", serviceId);
      if (error) throw new Error(error.message);
      onChange({ partsOrdered: next, ...(clearWaiting ? { waitingForParts: false } : {}) });
      qc.invalidateQueries({queryKey:["ticket-parts-progress",serviceId]});
      logTicketActivity(serviceId, next ? "Marked as Ordered" : "Ordered flag removed");
      // Turning Ordered on keeps the parts pause running (it only replaces the
      // Waiting for Parts flag), so the resume alert waits until both are off.
      const resumed = !next && !service?.waitingForParts;
      if (resumed) {
        await notifyPartsAvailable(notifyInfo, actorName());
        await notifyOverdueTargetDateReview(notifyInfo, "waiting for parts");
      }
      toast({
        title: next ? "Marked as Ordered" : "Ordered flag removed",
        description: clearWaiting
          ? "Waiting for Parts was switched off — the ticket stays on hold for parts."
          : resumed
            ? "Repair resumed — the assigned admin and technician were notified."
            : undefined,
      });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the Ordered flag.",
        variant: "destructive",
      });
    } finally {
      setBusyOrdered(false);
    }
  };

  const togglePreOrder = async (next: boolean) => {
    if (!serviceId || busyPreOrder) return;
    setBusyPreOrder(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({ has_pre_order: next, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceId);
      if (error) throw new Error(error.message);
      onChange({ hasPreOrder: next });
      logTicketActivity(serviceId, next ? "Marked as Pre-Order" : "Pre-Order flag removed");
      if (!next) await notifyOverdueTargetDateReview(notifyInfo, "pre-order");
      toast({ title: next ? "Pre-Order flagged" : "Pre-Order flag removed" });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the Pre-Order flag.",
        variant: "destructive",
      });
    } finally {
      setBusyPreOrder(false);
    }
  };

  const toggleBackjob = async (next: boolean) => {
    if (!serviceId || busyBackjob) return;
    setBusyBackjob(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({ is_backjob: next, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceId);
      if (error) throw new Error(error.message);
      onChange({ isBackjob: next });
      logTicketActivity(serviceId, next ? "Marked as Backjob" : "Backjob flag removed");
      toast({ title: next ? "Marked as Backjob" : "Backjob flag removed" });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the Backjob flag.",
        variant: "destructive",
      });
    } finally {
      setBusyBackjob(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber-300/60 bg-amber-50/60 p-3 space-y-3">
        {showPreOrder && (
          <div className="flex items-start justify-between gap-4 rounded-lg border border-border/60 bg-background/70 p-2.5">
            <div>
              <p className="text-sm font-semibold">Pre-Order</p>
              <p className="text-xs text-muted-foreground">
                {service?.hasPreOrder
                  ? "This ticket has a pre-order."
                  : "Turn on when this ticket has a pre-order."}
              </p>
            </div>
            <Switch checked={!!service?.hasPreOrder} disabled={busyPreOrder || readOnlyToggles} onCheckedChange={togglePreOrder} />
          </div>
        )}

        <div className="flex items-start justify-between gap-4 rounded-lg border border-border/60 bg-background/70 p-2.5">
          <div>
            <p className="text-sm font-semibold">Device Out with Client</p>
            <p className="text-xs text-muted-foreground">
              {service?.deviceOutWithClient
                ? "The device is currently with the client, so the ticket has no target date."
                : "Turn on when the client takes the device home while waiting. The target date is removed until it's back."}
            </p>
          </div>
          <Switch checked={!!service?.deviceOutWithClient} disabled={busyDeviceOut || readOnlyToggles} onCheckedChange={toggleDeviceOut} />
        </div>

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold">Waiting for Parts</p>
            <p className="text-xs text-muted-foreground">
              {automaticParts
                ? "Updated automatically from all part requests. Received parts stay paused until Approve & add."
                : service?.waitingForParts
                ? "Repair paused — parts/supplies are being procured. Turnaround time is not counting."
                : canToggleWaitingForParts && !readOnlyToggles
                  ? "Turn on when the repair is paused while parts/supplies are being procured."
                  : "Only management or inventory staff can switch this on or off."}
            </p>
          </div>
          <Switch
            aria-label="Waiting for Parts"
            checked={!!service?.waitingForParts}
            disabled={automaticParts || progress.isLoading || busyParts || !canToggleWaitingForParts || readOnlyToggles}
            onCheckedChange={toggleWaitingForParts}
          />
        </div>

        <div className="flex items-start justify-between gap-4 rounded-lg border border-border/60 bg-background/70 p-2.5">
          <div>
            <p className="text-sm font-semibold">Ordered</p>
            <p className="text-xs text-muted-foreground">
              {automaticParts
                ? "On while any request is Ordered. Mixed waiting and ordered requests can keep both flags on."
                : service?.partsOrdered
                ? "The parts for this ticket have been ordered."
                : canToggleOrdered && !readOnlyToggles
                  ? "Turn on once the parts have been ordered — this switches Waiting for Parts off."
                  : "Only management or inventory staff can switch this on or off."}
            </p>
          </div>
          <Switch aria-label="Ordered" checked={!!service?.partsOrdered} disabled={automaticParts || progress.isLoading || busyOrdered || readOnlyToggles || !canToggleOrdered} onCheckedChange={toggleOrdered} />
        </div>

      </div>

      {showBackjob && (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-purple-300/60 bg-purple-50/60 p-3">
          <div>
            <p className="text-sm font-semibold">Backjob</p>
            <p className="text-xs text-muted-foreground">
              {service?.isBackjob
                ? "This ticket is flagged as a backjob."
                : "Turn on when the device is back for the same issue."}
            </p>
          </div>
          <Switch checked={!!service?.isBackjob} disabled={busyBackjob} onCheckedChange={toggleBackjob} />
        </div>
      )}

      <div className="grid gap-3 rounded-xl border border-sky-300/60 bg-sky-50/60 p-3 sm:grid-cols-2 sm:items-start">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold">Device Accessory</p>
            <p className="text-xs text-muted-foreground">
              {service?.hasDeviceAccessory ? "Device came in with accessories." : "Turn on if the device came with accessories."}
            </p>
          </div>
          <Switch
            checked={!!service?.hasDeviceAccessory}
            disabled={busyAcc || readOnlyToggles}
            onCheckedChange={(v) => saveAccessories(v, service?.deviceAccessories || [])}
          />
        </div>
        {service?.hasDeviceAccessory && (
          <DeviceAccessoryPicker
            value={service?.deviceAccessories || []}
            disabled={busyAcc || readOnlyToggles}
            onChange={(list) => saveAccessories(true, list)}
          />
        )}
      </div>
    </div>
  );
}

export default TicketFlagsPanel;
