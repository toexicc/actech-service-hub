import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ClipboardList, Download, Search, ShoppingCart, TrendingUp, Warehouse } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatCard } from "@/components/ui/stat-card";
import { PageGuide } from "@/components/PageGuide";
import { useInventory } from "@/hooks/useInventory";
import { usePartRequestsAll } from "@/hooks/usePartRequests";
import { cleanDeviceModel } from "@/hooks/useServices";
import { useStockMovements } from "./StockMovementsPanel";
import { INVENTORY_REPORT_GUIDE } from "@/lib/pageGuides";
import { isOpenRequest } from "@/lib/partRequests";
import type { PrefillItem } from "@/lib/purchaseOrders";
import {
  DAY_MS,
  ORDER_FLAG_LABEL,
  effectiveDays,
  forecastPart,
  monthLabels,
  orderListCsv,
  partKey,
  periodChange,
  repairDemand,
  sortForecast,
  summarizeUsage,
  trackingStart,
  weeklyTotals,
  type ForecastRow,
  type OrderFlag,
} from "@/lib/inventoryForecast";
import { formatManilaDate } from "@/lib/timezone";
import { cn } from "@/lib/utils";

const WEEKS = 12;
const DEMAND_MONTHS = 3;
const SETTINGS_KEY = "inventoryReportSettings";

type Filter = "to_order" | OrderFlag | "all";

const FLAG_TONE: Record<OrderFlag, string> = {
  order_now: "border-destructive/30 bg-destructive/10 text-destructive",
  order_soon: "border-warning/30 bg-warning/10 text-warning",
  on_order: "border-info/30 bg-info/10 text-info",
  ok: "border-success/30 bg-success/10 text-success",
  overstock: "border-border bg-muted text-muted-foreground",
  not_moving: "border-border bg-muted text-muted-foreground",
};

const readSettings = () => {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    return {
      period: [30, 60, 90].includes(s.period) ? s.period : 30,
      leadTimeDays: Number.isFinite(s.leadTimeDays) ? s.leadTimeDays : 7,
      coverWeeks: Number.isFinite(s.coverWeeks) ? s.coverWeeks : 4,
    };
  } catch {
    return { period: 30, leadTimeDays: 7, coverWeeks: 4 };
  }
};

const pct = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n * 100)}%`;

/** Weekly usage as a tiny trend line (de-emphasis gray, latest week in the accent). */
function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const w = 64;
  const h = 18;
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, h - 2 - (v / max) * (h - 4)] as const);
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0 overflow-visible">
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="hsl(var(--muted-foreground))" strokeOpacity={0.55} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      {last && <circle cx={last[0]} cy={last[1]} r={2.5} fill="hsl(var(--primary))" />}
    </svg>
  );
}

/**
 * Inventory → Reports: how fast parts move and what to order. Usage is worked out from stock movements
 * (parts used on tickets or taken out, minus returns); order suggestions cover the supplier lead time plus
 * the weeks of stock to keep; repair demand comes from approved replacements on tickets.
 */
export function InventoryReportsPanel({ onCreatePo }: { onCreatePo?: (items: PrefillItem[]) => void } = {}) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState(readSettings);
  const [filter, setFilter] = useState<Filter>("to_order");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [demandAll, setDemandAll] = useState(false);
  const { period, leadTimeDays, coverWeeks } = settings;

  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  }, [settings]);

  // Load enough history for this period, the one before it, and the weekly chart.
  const historyDays = Math.max(2 * period, WEEKS * 7) + 1;
  const fromDay = useMemo(() => formatManilaDate(new Date(Date.now() - historyDays * DAY_MS), "yyyy-MM-dd"), [historyDays]);
  const { data: moves = [], isLoading: movesLoading } = useStockMovements({ from: fromDay });
  const { data: items = [], isLoading: itemsLoading } = useInventory();
  const { data: requests = [] } = usePartRequestsAll();

  const demandStart = useMemo(() => {
    const d = new Date(Date.now() + 8 * 3600_000);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (DEMAND_MONTHS - 1), 1) - 8 * 3600_000).toISOString();
  }, []);
  const { data: demandTickets = [], isLoading: demandLoading } = useQuery({
    queryKey: ["inventory-report-demand", demandStart],
    queryFn: async () => {
      const rows: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await (supabase as any)
          .from("services")
          .select("service_id, created_at, approved_services, brand, model, device_type")
          .gte("created_at", demandStart)
          .order("created_at", { ascending: false })
          .order("service_id", { ascending: true })
          .range(from, from + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return rows;
    },
    staleTime: 10 * 60 * 1000,
  });

  const report = useMemo(() => {
    const now = Date.now();
    const start = trackingStart(moves as any);
    const usage = summarizeUsage(moves as any, { now, periodDays: period, weeks: WEEKS });
    const days = effectiveDays(period, start, now);
    const stocked = new Set(items.map((i) => partKey(i.partId)));

    // Parts requested for tickets that still have to be ordered.
    const waiting = new Map<string, number>();
    const toOrder = new Map<string, { name: string; sku: string | null; qty: number; tickets: Set<string>; oldest: string; inList: boolean }>();
    requests.forEach((r) => {
      if (r.kind === "return" || r.status !== "For Ordering" || !isOpenRequest(r.status)) return;
      const key = partKey(r.part_id);
      const inList = !!key && stocked.has(key);
      if (inList) waiting.set(key, (waiting.get(key) ?? 0) + (r.quantity || 1));
      const groupKey = inList ? key : `name:${(r.part_name || "").trim().toLowerCase()}`;
      const g = toOrder.get(groupKey) ?? { name: r.part_name || r.part_id || "Part", sku: r.part_id, qty: 0, tickets: new Set<string>(), oldest: r.created_at, inList };
      g.qty += r.quantity || 1;
      if (r.service_id) g.tickets.add(r.service_id);
      if (r.created_at < g.oldest) g.oldest = r.created_at;
      toOrder.set(groupKey, g);
    });

    const rows = sortForecast(
      items.map((i) => {
        const key = partKey(i.partId);
        const u = usage.get(key);
        return forecastPart(
          { partId: i.partId, partName: i.partName, onHand: i.quantity, reorderLevel: i.reorderLevel, onOrder: i.storedStatus === "On Order", waitingQty: waiting.get(key) ?? 0 },
          u,
          { leadTimeDays, coverWeeks },
          days,
          u ? periodChange(u.used, u.prevUsed, period, start, now) : null,
          WEEKS,
        );
      }),
    );

    const totalUsed = rows.reduce((s, r) => s + r.used, 0);
    const prevTotal = rows.reduce((s, r) => s + r.prevUsed, 0);
    const weekly = weeklyTotals(usage, WEEKS);
    // Leave out weeks before usage tracking started: they'd read as "nothing used".
    const firstWeek = start === null ? WEEKS : Math.max(0, WEEKS - 1 - Math.floor((now - start) / (7 * DAY_MS)));
    const weeklyData = weekly
      .map((units, i) => {
        const weeksAgo = WEEKS - 1 - i;
        const end = now - weeksAgo * 7 * DAY_MS;
        return { label: formatManilaDate(new Date(end - 6 * DAY_MS), "MMM d"), units, i };
      })
      .slice(firstWeek);

    const counts: Record<OrderFlag, number> = { order_now: 0, order_soon: 0, on_order: 0, ok: 0, overstock: 0, not_moving: 0 };
    rows.forEach((r) => {
      if (r.used > 0 || r.onHand > 0 || r.waitingQty > 0 || r.flag === "order_now") counts[r.flag] += 1;
    });

    return {
      start,
      days,
      rows,
      totalUsed,
      change: periodChange(totalUsed, prevTotal, period, start, now),
      fast: rows.filter((r) => r.used > 0).sort((a, b) => b.used - a.used).slice(0, 10),
      weeklyData,
      counts,
      toOrder: [...toOrder.values()].sort((a, b) => b.qty - a.qty || a.oldest.localeCompare(b.oldest)),
      waitingTickets: new Set([...toOrder.values()].flatMap((g) => [...g.tickets])).size,
      notMovingUnits: rows.filter((r) => r.flag === "not_moving").reduce((s, r) => s + r.onHand, 0),
    };
  }, [moves, items, requests, period, leadTimeDays, coverWeeks]);

  const demand = useMemo(() => {
    const now = Date.now();
    const tickets = demandTickets.map((t: any) => ({
      created_at: t.created_at,
      approved_services: t.approved_services,
      device: cleanDeviceModel(t.model, t.device_type, t.brand) || t.device_type || "",
    }));
    return { rows: repairDemand(tickets, { now, months: DEMAND_MONTHS }), months: monthLabels(now, DEMAND_MONTHS) };
  }, [demandTickets]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return report.rows.filter((r) => {
      const active = r.used > 0 || r.onHand > 0 || r.waitingQty > 0 || r.flag === "order_now";
      if (filter === "to_order" && !(r.flag === "order_now" || r.flag === "order_soon" || r.flag === "on_order")) return false;
      if (filter === "all" && !active) return false;
      if (filter !== "to_order" && filter !== "all" && r.flag !== filter) return false;
      return !q || r.partName.toLowerCase().includes(q) || r.partId.toLowerCase().includes(q);
    });
  }, [report.rows, filter, search]);

  const downloadOrderList = () => {
    const csv = orderListCsv(report.rows);
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `order-list-${formatManilaDate(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const loading = movesLoading || itemsLoading;
  const trackedSince = report.start ? formatManilaDate(new Date(report.start), "MMM d, yyyy") : null;
  const trackedDays = report.start ? Math.max(1, Math.round((Date.now() - report.start) / DAY_MS)) : 0;
  const orderable = report.rows.filter((r) => (r.flag === "order_now" || r.flag === "order_soon") && r.suggested > 0).length;
  // "Create purchase order" uses the suggestions on screen, so a search (brand, model) narrows it to one supplier's parts.
  const toPurchase = visible.filter((r) => (r.flag === "order_now" || r.flag === "order_soon") && r.suggested > 0);
  const fastMax = Math.max(1, ...report.fast.map((r) => r.used));
  const shown = showAll ? visible : visible.slice(0, 40);
  const demandShown = demandAll ? demand.rows : demand.rows.slice(0, 15);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Inventory report</CardTitle>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Fast-moving parts and what to order.
              {trackedSince
                ? ` Usage is recorded from ${trackedSince} (${trackedDays} day${trackedDays === 1 ? "" : "s"}), so suggestions get better as more weeks are recorded.`
                : " No usage recorded yet."}
            </p>
          </div>
          <PageGuide guide={INVENTORY_REPORT_GUIDE} label="How it works" />
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Period</Label>
              <Select value={String(period)} onValueChange={(v) => setSettings((s) => ({ ...s, period: Number(v) }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[30, 60, 90].map((d) => <SelectItem key={d} value={String(d)}>Last {d} days</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="lead-time" className="text-xs">Supplier lead time (days)</Label>
              <Input id="lead-time" type="number" min={0} max={90} value={leadTimeDays}
                onChange={(e) => setSettings((s) => ({ ...s, leadTimeDays: Math.min(90, Math.max(0, parseInt(e.target.value, 10) || 0)) }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cover-weeks" className="text-xs">Keep stock for (weeks)</Label>
              <Input id="cover-weeks" type="number" min={1} max={26} value={coverWeeks}
                onChange={(e) => setSettings((s) => ({ ...s, coverWeeks: Math.min(26, Math.max(1, parseInt(e.target.value, 10) || 1)) }))} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={`Parts used, last ${period} days`}
          value={loading ? "…" : report.totalUsed.toLocaleString()}
          hint={report.change === null ? "Not enough history to compare yet" : `${pct(report.change)} vs the ${period} days before`}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="Order now"
          value={loading ? "…" : report.counts.order_now}
          hint={`${report.counts.order_soon} more to order soon`}
          tone="destructive"
          icon={<AlertTriangle className="h-4 w-4" />}
          onClick={() => setFilter("order_now")}
        />
        <StatCard
          label="Tickets waiting for parts"
          value={report.waitingTickets}
          hint={`${report.toOrder.length} part${report.toOrder.length === 1 ? "" : "s"} to order for them`}
          tone="warning"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatCard
          label="Not moving"
          value={loading ? "…" : report.counts.not_moving}
          hint={`${report.notMovingUnits.toLocaleString()} units in stock, no use in ${period} days`}
          tone="default"
          icon={<Warehouse className="h-4 w-4" />}
          onClick={() => setFilter("not_moving")}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Parts used per week</CardTitle>
            <p className="text-xs text-muted-foreground">All parts, in 7-day weeks ending today. Hover a week for its total.</p>
          </CardHeader>
          <CardContent>
            {report.weeklyData.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No usage recorded yet.</p>
            ) : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.weeklyData} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                    <Tooltip
                      cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }}
                      contentStyle={{ borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))", fontSize: 12 }}
                      formatter={(v: any) => [`${v} units`, "Used"]}
                      labelFormatter={(l: any) => `Week of ${l}`}
                    />
                    <Bar dataKey="units" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={24}>
                      <LabelList
                        dataKey="units"
                        content={(p: any) =>
                          p.index === report.weeklyData.length - 1 ? (
                            <text x={p.x + p.width / 2} y={p.y - 6} textAnchor="middle" fontSize={11} fill="hsl(var(--foreground))">{p.value}</text>
                          ) : null
                        }
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Fast movers, last {period} days</CardTitle>
            <p className="text-xs text-muted-foreground">Units used, with the change against the {period} days before when there's enough history.</p>
          </CardHeader>
          <CardContent>
            {report.fast.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No parts used in this period.</p>
            ) : (
              <ol className="space-y-2">
                {report.fast.map((r) => (
                  <li key={r.partId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
                    <div className="min-w-0">
                      <p className="truncate text-sm" title={r.partName}>{r.partName}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">{r.partId}</p>
                    </div>
                    <div className="col-span-2 h-2 rounded-full bg-muted sm:col-span-1 sm:order-none order-last" aria-hidden>
                      <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(4, (r.used / fastMax) * 100)}%` }} />
                    </div>
                    <p className="text-right text-sm tabular-nums">
                      <span className="font-semibold">{r.used}</span>
                      {r.change !== null && r.change !== 0 && (
                        <span className="ml-1.5 text-xs text-muted-foreground">{r.change > 0 ? "▲" : "▼"} {pct(r.change)}</span>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-3">
          <div>
            <CardTitle className="text-base">Order suggestions</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Enough for {leadTimeDays} day{leadTimeDays === 1 ? "" : "s"} of lead time plus {coverWeeks} week{coverWeeks === 1 ? "" : "s"} of stock, at the rate used over the last {report.days} days, plus parts tickets are waiting for. Re-order levels are kept.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={downloadOrderList} disabled={!orderable}>
              <Download className="mr-1.5 h-4 w-4" />
              Order list (CSV)
            </Button>
            {onCreatePo && (
              <Button
                size="sm"
                onClick={() => onCreatePo(toPurchase.map((r) => ({ partId: r.partId, partName: r.partName, quantity: r.suggested })))}
                disabled={!toPurchase.length}
                title="Start a purchase order with the suggestions shown below"
              >
                <ShoppingCart className="mr-1.5 h-4 w-4" />
                Create purchase order{toPurchase.length ? ` (${toPurchase.length})` : ""}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["to_order", `To order (${report.counts.order_now + report.counts.order_soon + report.counts.on_order})`],
                ["order_now", `Order now (${report.counts.order_now})`],
                ["order_soon", `Order soon (${report.counts.order_soon})`],
                ["on_order", `On order (${report.counts.on_order})`],
                ["ok", `OK (${report.counts.ok})`],
                ["overstock", `Overstock (${report.counts.overstock})`],
                ["not_moving", `Not moving (${report.counts.not_moving})`],
                ["all", "All"],
              ] as [Filter, string][]
            ).map(([f, text]) => (
              <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => { setFilter(f); setShowAll(false); }}>
                {text}
              </Button>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search part name or SKU…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : visible.length === 0 ? (
            <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">Nothing here.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Part</th>
                    <th className="px-3 py-2 text-left font-medium">Trend ({WEEKS} wks)</th>
                    <th className="px-3 py-2 text-right font-medium">On hand</th>
                    <th className="px-3 py-2 text-right font-medium">Used</th>
                    <th className="px-3 py-2 text-right font-medium">Per week</th>
                    <th className="px-3 py-2 text-right font-medium">Weeks left</th>
                    <th className="px-3 py-2 text-right font-medium">Tickets waiting</th>
                    <th className="px-3 py-2 text-right font-medium">Suggested order</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((r: ForecastRow) => (
                    <tr key={r.partId} className="align-middle">
                      <td className="max-w-[18rem] px-3 py-2">
                        <p className="truncate" title={r.partName}>{r.partName}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {r.partId}{r.reorderLevel > 0 ? ` · re-order at ${r.reorderLevel}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-2"><Sparkline values={r.weekly} /></td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.onHand}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.used}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.perWeek || "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.weeksLeft === null ? "—" : r.weeksLeft}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.waitingQty || "—"}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums", r.suggested > 0 && "font-semibold")}>{r.suggested || "—"}</td>
                      <td className="px-3 py-2">
                        <span className={cn("inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", FLAG_TONE[r.flag])}>
                          {ORDER_FLAG_LABEL[r.flag]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {visible.length > shown.length && (
            <Button variant="ghost" size="sm" onClick={() => setShowAll(true)}>Show all {visible.length}</Button>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0 pb-2">
            <div>
              <CardTitle className="text-base">Waiting to be ordered for tickets</CardTitle>
              <p className="text-xs text-muted-foreground">Part requests marked For Ordering (not in stock when they were requested).</p>
            </div>
            {onCreatePo && report.toOrder.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onCreatePo(report.toOrder.map((g) => ({ partId: g.inList ? g.sku : null, partName: g.name, quantity: g.qty })))}
                title="Parts in the parts list are linked to these tickets when the purchase order is approved"
              >
                <ShoppingCart className="mr-1.5 h-4 w-4" />
                Order these
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {report.toOrder.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nothing waiting to be ordered.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {report.toOrder.map((g) => (
                  <li key={(g.sku ?? "") + g.name} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm">{g.qty}× {g.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {g.inList ? <span className="font-mono">{g.sku}</span> : "Not in the parts list"}
                        {" · "}oldest request {Math.max(0, Math.round((Date.now() - new Date(g.oldest).getTime()) / DAY_MS))} day(s) ago
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[...g.tickets].slice(0, 4).map((t) => (
                        <button key={t} type="button" className="font-mono text-xs text-primary hover:underline" onClick={() => navigate(`/manage-client?serviceId=${encodeURIComponent(t)}`)}>
                          {t}
                        </button>
                      ))}
                      {g.tickets.size > 4 && <span className="text-xs text-muted-foreground">+{g.tickets.size - 4}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Repair demand by device</CardTitle>
            <p className="text-xs text-muted-foreground">
              Approved replacements on tickets, by intake month ({demand.months[demand.months.length - 1]} so far). Useful for parts you don't stock yet.
            </p>
          </CardHeader>
          <CardContent>
            {demandLoading ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
            ) : demand.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No approved replacements in this time.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Repair · device</th>
                      {demand.months.map((m) => <th key={m} className="px-2 py-2 text-right font-medium">{m}</th>)}
                      <th className="px-3 py-2 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {demandShown.map((d) => (
                      <tr key={d.kind + d.device}>
                        <td className="max-w-[16rem] px-3 py-1.5">
                          <p className="truncate">{d.kind}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{d.device}</p>
                        </td>
                        {d.counts.map((c, i) => <td key={i} className="px-2 py-1.5 text-right tabular-nums">{c || "—"}</td>)}
                        <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{d.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {demand.rows.length > demandShown.length && (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => setDemandAll(true)}>Show all {demand.rows.length}</Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
