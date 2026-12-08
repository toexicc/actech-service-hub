import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ClipboardList, Download, PackageCheck, Plus, Search, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatCard } from "@/components/ui/stat-card";
import { PageGuide } from "@/components/PageGuide";
import { useAuth } from "@/hooks/useAuth";
import { usePurchaseOrders } from "@/hooks/usePurchaseOrders";
import { csvFilename, downloadCsv } from "@/lib/csvExport";
import { PURCHASE_ORDER_GUIDE } from "@/lib/pageGuides";
import {
  formatPoDate,
  isLate,
  isReceivable,
  matchesPoSearch,
  poCosts,
  receiptTotal,
  type PrefillItem,
  type PurchaseOrder,
} from "@/lib/purchaseOrders";
import { formatManilaDate } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import { PoStatusBadge, ReceivedBar, peso } from "./PurchaseOrderBits";
import { PurchaseOrderDetailDialog } from "./PurchaseOrderDetailDialog";
import { PurchaseOrderFormDialog } from "./PurchaseOrderFormDialog";

type View = "open" | "approve" | "draft" | "ordered" | "late" | "Completed" | "Closed" | "Cancelled" | "all";

const inView = (po: PurchaseOrder, v: View, today: string) => {
  switch (v) {
    case "open": return !["Completed", "Closed", "Cancelled"].includes(po.status);
    case "approve": return po.status === "Pending Approval";
    case "draft": return po.status === "Draft";
    case "ordered": return isReceivable(po.status);
    case "late": return isLate(po, today);
    case "all": return true;
    default: return po.status === v;
  }
};

/**
 * Inventory → Purchase Orders. Lists every PO with receiving progress and costs; opening one shows the
 * actions the person may take. `openPo` (the ?po= link from notifications) opens that PO.
 */
export function PurchaseOrdersPanel({
  openPo,
  onOpenPoChange,
  prefill,
  onPrefillUsed,
}: {
  openPo: string | null;
  onOpenPoChange: (poNumber: string | null) => void;
  /** Items to start a new purchase order with (from Reports). */
  prefill?: PrefillItem[] | null;
  onPrefillUsed?: () => void;
}) {
  const { hasInventoryAccess } = useAuth();
  const { data: pos = [], isLoading, error } = usePurchaseOrders();
  const [view, setView] = useState<View>("open");
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PurchaseOrder | null>(null);
  const [formPrefill, setFormPrefill] = useState<PrefillItem[] | null>(null);

  // "Create purchase order" from Reports: open a new one with those items.
  useEffect(() => {
    if (!prefill?.length || !hasInventoryAccess) return;
    setEditing(null);
    setFormPrefill(prefill);
    setFormOpen(true);
    onPrefillUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, hasInventoryAccess]);

  const today = formatManilaDate(new Date(), "yyyy-MM-dd");
  const month = today.slice(0, 7);

  const stats = useMemo(() => {
    const open = pos.filter((p) => isReceivable(p.status));
    let receivedThisMonth = 0;
    let deliveries = 0;
    pos.forEach((p) =>
      (p.purchase_order_receipts ?? []).forEach((r) => {
        if (formatManilaDate(r.received_at, "yyyy-MM") === month) {
          receivedThisMonth += receiptTotal(r);
          deliveries += 1;
        }
      }),
    );
    return {
      approve: pos.filter((p) => p.status === "Pending Approval").length,
      onOrder: open.length,
      outstanding: open.reduce((s, p) => s + poCosts(p).outstanding, 0),
      late: pos.filter((p) => isLate(p, today)).length,
      receivedThisMonth,
      deliveries,
    };
  }, [pos, month, today]);

  const counts = useMemo(() => {
    const c: Record<View, number> = { open: 0, approve: 0, draft: 0, ordered: 0, late: 0, Completed: 0, Closed: 0, Cancelled: 0, all: pos.length };
    pos.forEach((p) => (["open", "approve", "draft", "ordered", "late", "Completed", "Closed", "Cancelled"] as View[]).forEach((v) => { if (inView(p, v, today)) c[v] += 1; }));
    return c;
  }, [pos, today]);

  const suppliers = useMemo(() => {
    const names = new Set<string>(pos.map((p: PurchaseOrder) => p.supplier_name).filter(Boolean));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [pos]);

  const visible = useMemo(
    () =>
      pos.filter(
        (p) =>
          inView(p, view, today) &&
          (supplier === "all" || p.supplier_name === supplier) &&
          (!from || p.order_date.slice(0, 10) >= from) &&
          (!to || p.order_date.slice(0, 10) <= to) &&
          matchesPoSearch(p, search),
      ),
    [pos, view, supplier, from, to, search, today],
  );
  const shown = showAll ? visible : visible.slice(0, 50);
  const selected = openPo ? pos.find((p) => p.po_number === openPo) ?? null : null;

  const downloadList = () => {
    downloadCsv({
      filename: csvFilename("purchase-orders"),
      headers: ["PO #", "Status", "Supplier", "Order date", "Expected", "Items", "Ordered units", "Received units", "Estimated total", "Received so far", "Still to receive", "Price difference", "Created by", "Approved by"],
      rows: visible.map((p) => {
        const c = poCosts(p);
        return [
          p.po_number, p.status, p.supplier_name, p.order_date?.slice(0, 10), p.expected_date?.slice(0, 10) ?? "",
          (p.purchase_order_lines ?? []).length, c.orderedUnits, c.receivedUnits,
          c.estimated.toFixed(2), c.actual.toFixed(2), c.outstanding.toFixed(2), c.priceVariance.toFixed(2),
          p.created_by_name ?? "", p.approved_by_name ?? "",
        ];
      }),
    });
  };

  const openNew = () => { setEditing(null); setFormPrefill(null); setFormOpen(true); };
  const filtersOn = view !== "open" || supplier !== "all" || !!from || !!to || !!search.trim();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="To approve" value={stats.approve} hint="Waiting for a manager" icon={<ClipboardList className="h-4 w-4" />} tone="warning" onClick={() => setView("approve")} />
        <StatCard label="On order" value={stats.onOrder} hint={`${peso(stats.outstanding)} still to receive`} icon={<ShoppingCart className="h-4 w-4" />} tone="primary" onClick={() => setView("ordered")} />
        <StatCard label="Late" value={stats.late} hint="Past the expected delivery date" icon={<AlertTriangle className="h-4 w-4" />} tone={stats.late ? "destructive" : "default"} onClick={() => setView("late")} />
        <StatCard label="Received this month" value={peso(stats.receivedThisMonth)} hint={`${stats.deliveries} deliver${stats.deliveries === 1 ? "y" : "ies"}`} icon={<PackageCheck className="h-4 w-4" />} tone="success" />
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-3">
          <div>
            <CardTitle className="text-base">Purchase orders</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Draft → sent for approval → approved by another manager (Ordered) → received in one or more deliveries. Stock only goes up when a delivery is received.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PageGuide guide={PURCHASE_ORDER_GUIDE} label="How it works" />
            <Button size="sm" variant="outline" onClick={downloadList} disabled={!visible.length}>
              <Download className="mr-1.5 h-4 w-4" /> Download CSV
            </Button>
            {hasInventoryAccess && (
              <Button size="sm" onClick={openNew}>
                <Plus className="mr-1.5 h-4 w-4" /> New purchase order
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["open", "Open"],
                ["approve", "To approve"],
                ["draft", "Drafts"],
                ["ordered", "On order"],
                ...((counts.late > 0 || view === "late" ? [["late", "Late"]] : []) as [View, string][]),
                ["Completed", "Completed"],
                ["Closed", "Closed"],
                ["Cancelled", "Cancelled"],
                ["all", "All"],
              ] as [View, string][]
            ).map(([v, text]) => (
              <Button key={v} size="sm" variant={view === v ? "default" : "outline"} onClick={() => { setView(v); setShowAll(false); }}>
                {text} ({counts[v]})
              </Button>
            ))}
          </div>
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_200px_150px_150px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search PO #, supplier, part, SKU or delivery receipt…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={supplier} onValueChange={setSupplier}>
              <SelectTrigger aria-label="Supplier"><SelectValue placeholder="All suppliers" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All suppliers</SelectItem>
                {suppliers.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="po-from" className="shrink-0 text-xs text-muted-foreground">From</Label>
              <Input id="po-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="po-to" className="shrink-0 text-xs text-muted-foreground">To</Label>
              <Input id="po-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          {filtersOn && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => { setView("open"); setSupplier("all"); setFrom(""); setTo(""); setSearch(""); }}
            >
              Clear filters
            </button>
          )}

          {isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : error ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 py-6 text-center text-sm text-destructive">
              Couldn't load purchase orders. {(error as Error).message}
            </p>
          ) : visible.length === 0 ? (
            <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              {pos.length === 0
                ? "No purchase orders yet. Start one with New purchase order, or from Reports → Order suggestions."
                : "No purchase orders match these filters."}
            </p>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-lg border md:block">
                <table className="w-full min-w-[900px] text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">PO #</th>
                      <th className="px-3 py-2 text-left font-medium">Supplier</th>
                      <th className="px-3 py-2 text-left font-medium">Ordered / expected</th>
                      <th className="px-3 py-2 text-left font-medium">Received</th>
                      <th className="px-3 py-2 text-right font-medium">Estimated</th>
                      <th className="px-3 py-2 text-right font-medium">Received so far</th>
                      <th className="px-3 py-2 text-right font-medium">Still to receive</th>
                      <th className="px-3 py-2 text-left font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shown.map((p) => {
                      const c = poCosts(p);
                      const late = isLate(p, today);
                      return (
                        <tr key={p.id} className="cursor-pointer hover:bg-muted/40" onClick={() => onOpenPoChange(p.po_number)}>
                          <td className="px-3 py-2">
                            <button type="button" className="font-mono text-xs font-medium text-primary hover:underline" onClick={(e) => { e.stopPropagation(); onOpenPoChange(p.po_number); }}>
                              {p.po_number}
                            </button>
                            <p className="text-[11px] text-muted-foreground">{(p.purchase_order_lines ?? []).length} item{(p.purchase_order_lines ?? []).length === 1 ? "" : "s"} · {p.created_by_name || "—"}</p>
                          </td>
                          <td className="max-w-[220px] truncate px-3 py-2">{p.supplier_name}</td>
                          <td className="px-3 py-2 text-xs">
                            <p>{formatPoDate(p.order_date)}</p>
                            {p.expected_date && (
                              <p className={cn("text-muted-foreground", late && "font-medium text-destructive")}>
                                {late ? "Late · " : "Expected "}{formatPoDate(p.expected_date)}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2"><ReceivedBar received={c.receivedUnits} ordered={c.orderedUnits} /></td>
                          <td className="px-3 py-2 text-right tabular-nums">{peso(c.estimated)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{c.actual > 0 ? peso(c.actual) : "—"}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{c.outstanding > 0 ? peso(c.outstanding) : "—"}</td>
                          <td className="px-3 py-2"><PoStatusBadge status={p.status} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="space-y-2 md:hidden">
                {shown.map((p) => {
                  const c = poCosts(p);
                  const late = isLate(p, today);
                  return (
                    <li key={p.id}>
                      <button type="button" className="w-full space-y-2 rounded-lg border p-3 text-left hover:bg-muted/40" onClick={() => onOpenPoChange(p.po_number)}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-sm font-medium text-primary">{p.po_number}</p>
                            <p className="truncate text-sm">{p.supplier_name}</p>
                          </div>
                          <PoStatusBadge status={p.status} />
                        </div>
                        <p className={cn("text-xs text-muted-foreground", late && "font-medium text-destructive")}>
                          Ordered {formatPoDate(p.order_date)}
                          {p.expected_date ? ` · ${late ? "late, expected" : "expected"} ${formatPoDate(p.expected_date)}` : ""}
                        </p>
                        <ReceivedBar received={c.receivedUnits} ordered={c.orderedUnits} />
                        <p className="text-xs tabular-nums">
                          Estimated {peso(c.estimated)}
                          {c.actual > 0 && ` · received ${peso(c.actual)}`}
                          {c.outstanding > 0 && ` · still to receive ${peso(c.outstanding)}`}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {visible.length > shown.length && (
                <Button variant="outline" size="sm" className="w-full" onClick={() => setShowAll(true)}>
                  Show all {visible.length}
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <PurchaseOrderDetailDialog
        po={selected}
        open={!!selected}
        onOpenChange={(o) => { if (!o) onOpenPoChange(null); }}
        onEdit={(p) => { onOpenPoChange(null); setFormPrefill(null); setEditing(p); setFormOpen(true); }}
      />
      <PurchaseOrderFormDialog
        open={formOpen}
        onOpenChange={(o) => { setFormOpen(o); if (!o) { setEditing(null); setFormPrefill(null); } }}
        po={editing}
        prefill={formPrefill}
        pos={pos}
        onSaved={(s) => onOpenPoChange(s.po_number)}
      />
    </div>
  );
}

export default PurchaseOrdersPanel;
