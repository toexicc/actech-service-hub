import { cn } from "@/lib/utils";
import { PO_STATUS_HINT, poStatusTone, type PoStatus, type PoTone } from "@/lib/purchaseOrders";

const TONE: Record<PoTone, string> = {
  draft: "bg-muted text-muted-foreground border-border",
  pending: "bg-warning/10 text-warning border-warning/30",
  ordered: "bg-primary/10 text-primary border-primary/25",
  partial: "bg-info/10 text-info border-info/30",
  done: "bg-success/10 text-success border-success/30",
  closed: "bg-secondary text-secondary-foreground border-border",
  cancelled: "bg-destructive/10 text-destructive border-destructive/25",
};

/** Purchase order status, with what it means on hover. */
export function PoStatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      title={PO_STATUS_HINT[status as PoStatus]}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        TONE[poStatusTone(status)],
        className,
      )}
    >
      {status}
    </span>
  );
}

export const peso = (n: number) =>
  "₱" + (Number(n) || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Received units out of ordered units. */
export function ReceivedBar({ received, ordered, className }: { received: number; ordered: number; className?: string }) {
  const pct = ordered > 0 ? Math.min(100, Math.round((received / ordered) * 100)) : 0;
  return (
    <div className={cn("min-w-[96px]", className)}>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Received"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className={cn("h-full rounded-full", pct >= 100 ? "bg-success" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
        {received} of {ordered} received
      </p>
    </div>
  );
}
