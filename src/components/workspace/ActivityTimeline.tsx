import { useEffect, useState } from "react";
import { Activity, Loader2, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { displayDate } from "@/lib/timezone";
import { WorkspacePanel } from "./WorkspacePanel";
import { Button } from "@/components/ui/button";
import { isPartsLogAction, partsLogFilter } from "@/lib/partRequests";
import { cn } from "@/lib/utils";

interface ActivityLogRow {
  id: string;
  actor_name: string | null;
  action: string;
  changes: any;
  created_at: string;
}

const roleOf = (changes: any): string => {
  const r = changes && typeof changes === "object" ? changes.role : null;
  if (!r || r === "system") return "";
  return String(r);
};

/** Field-diff entries stored alongside the log (label -> {from,to}). */
const detailEntries = (changes: any): Array<[string, { from?: string; to?: string } | any]> => {
  if (!changes || typeof changes !== "object") return [];
  return Object.entries(changes).filter(([k]) => k !== "role");
};

function LogItem({ row }: { row: ActivityLogRow }) {
  const [open, setOpen] = useState(false);
  const role = roleOf(row.changes);
  const details = detailEntries(row.changes);

  return (
    <li className="px-4 py-3">
      <p className="text-sm text-foreground">
        <span className="font-medium">{row.actor_name || "System"}</span>
        {role && (
          <span className="ml-1 text-[10px] uppercase tracking-wider text-muted-foreground">({role})</span>
        )}{" "}
        <span className="text-muted-foreground">{row.action}</span>
      </p>
      <div className="mt-1 flex items-center gap-2">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {displayDate(row.created_at, "MMM dd, yyyy · hh:mm a")}
        </p>
        {details.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-primary hover:underline"
          >
            {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            Details
          </button>
        )}
      </div>
      {open && details.length > 0 && (
        <div className="mt-2 space-y-1 rounded-lg border border-border/60 bg-background/60 p-2">
          {details.map(([label, value]) => (
            <div key={label} className="text-xs">
              <span className="font-medium text-foreground">{label}: </span>
              {value && typeof value === "object" && ("from" in value || "to" in value) ? (
                <span className="text-muted-foreground">
                  {String((value as any).from ?? "(empty)")} → {String((value as any).to ?? "(empty)")}
                </span>
              ) : (
                <span className="text-muted-foreground break-words">{String(value ?? "")}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </li>
  );
}

export function ActivityTimeline({
  serviceId,
  limit = 40,
  partsFilter = true,
}: {
  /** The ticket ID, or any other logged record's ID (a purchase order number). */
  serviceId?: string;
  limit?: number;
  /** Show the All / Parts switch (tickets only). */
  partsFilter?: boolean;
}) {
  const [rows, setRows] = useState<ActivityLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [take, setTake] = useState(limit);
  const [hasMore, setHasMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // "Parts": only requests, returns, approvals, direct adds, defective parts, stock changes and Waiting for Parts.
  const [partsOnly, setPartsOnly] = useState(false);

  useEffect(() => {
    setTake(limit);
  }, [serviceId, limit, partsOnly]);

  /**
   * Payments and voids are logged from the payment modal and the transaction
   * tracker after this panel has already loaded, so listen for new rows on this
   * ticket and pull them in without a page reload.
   */
  useEffect(() => {
    if (!serviceId) return;
    // Unique topic per mount: reusing a topic that is still subscribed makes
    // Supabase throw ("cannot add postgres_changes callbacks after subscribe").
    const topic = `activity-${serviceId}-${Math.random().toString(36).slice(2)}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(topic)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "activity_logs", filter: `entity_id=eq.${serviceId}` },
          () => setReloadKey((k) => k + 1),
        )
        .subscribe();
    } catch {
      // Live updates are a convenience — the Refresh button still works.
      channel = null;
    }
    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [serviceId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!serviceId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const query = () =>
          supabase.from("activity_logs").select("id, actor_name, action, changes, created_at").eq("entity_id", serviceId);
        let list: ActivityLogRow[] = [];
        if (partsOnly) {
          const { data, error } = await query().or(partsLogFilter()).order("created_at", { ascending: false }).limit(take + 1);
          if (!error) list = (data as ActivityLogRow[]) ?? [];
          else {
            // Fallback: filter a larger page here if the filtered query isn't accepted.
            const { data: all } = await query().order("created_at", { ascending: false }).limit((take + 1) * 5);
            list = ((all as ActivityLogRow[]) ?? []).filter((r) => isPartsLogAction(r.action)).slice(0, take + 1);
          }
        } else {
          const { data } = await query().order("created_at", { ascending: false }).limit(take + 1);
          list = (data as ActivityLogRow[]) ?? [];
        }
        if (!cancelled) {
          setHasMore(list.length > take);
          setRows(list.slice(0, take));
        }
      } catch {
        if (!cancelled) setRows([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [serviceId, take, reloadKey, partsOnly]);

  return (
    <WorkspacePanel
      title="Activity"
      icon={<Activity className="h-4 w-4" />}
      bodyClassName="p-0"
      action={
        <div className="flex items-center gap-1">
          {partsFilter && <div className="flex rounded-md border border-border/60 p-0.5" role="group" aria-label="Show">
            {([
              [false, "All"],
              [true, "Parts"],
            ] as const).map(([value, text]) => (
              <button
                key={text}
                type="button"
                aria-pressed={partsOnly === value}
                onClick={() => setPartsOnly(value)}
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
                  partsOnly === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {text}
              </button>
            ))}
          </div>}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            onClick={() => setReloadKey((k) => k + 1)}
          >
            <RefreshCw className={`mr-1 h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      }
    >
      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground px-4 py-4">{partsOnly ? "No parts activity yet." : "No activity yet."}</p>
      ) : (
        <>
          <ul className="divide-y divide-border/50 max-h-96 overflow-y-auto">
            {rows.map((r) => (
              <LogItem key={r.id} row={r} />
            ))}
          </ul>
          {hasMore && (
            <div className="p-3">
              <Button variant="outline" size="sm" className="w-full" onClick={() => setTake((t) => t + 40)}>
                Load more activity
              </Button>
            </div>
          )}
        </>
      )}
    </WorkspacePanel>
  );
}

export default ActivityTimeline;
