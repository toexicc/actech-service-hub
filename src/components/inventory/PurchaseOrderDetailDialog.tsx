import { Fragment, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Ban, CalendarClock, CheckCircle2, Download, Loader2, Lock, PackageCheck, Pencil, Printer, Send, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActivityTimeline } from "@/components/workspace/ActivityTimeline";
import { RequestStatusBadge } from "@/components/parts/RequestBits";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { usePartRequestsAll } from "@/hooks/usePartRequests";
import { approvePo, cancelPo, closePo, sendBackPo, submitPo, updateOpenPo, useRefreshAfterPo } from "@/hooks/usePurchaseOrders";
import { downloadPdfBytes, printPdfBytes } from "@/lib/pdfActions";
import { generatePurchaseOrderPdf, purchaseOrderFilename } from "@/lib/purchaseOrderPdf";
import {
  DEFAULT_SHIP_TO,
  PO_STATUS_HINT,
  formatPoDate,
  isLate,
  poActions,
  poCosts,
  receiptTotal,
  remainingQty,
  type PoStatus,
  type PurchaseOrder,
} from "@/lib/purchaseOrders";
import { formatManilaDate } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import { PoStatusBadge, ReceivedBar, peso } from "./PurchaseOrderBits";
import { ReceiveDeliveryDialog } from "./ReceiveDeliveryDialog";

type Ask = "sendBack" | "close" | "cancel";

const when = (ts: string | null | undefined) => (ts ? formatManilaDate(ts, "MMM d, yyyy h:mm a") : "");

export function PurchaseOrderDetailDialog({
  po,
  open,
  onOpenChange,
  onEdit,
}: {
  po: PurchaseOrder | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (po: PurchaseOrder) => void;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, isManagement, hasInventoryAccess } = useAuth();
  const refresh = useRefreshAfterPo();
  const { data: requests = [] } = usePartRequestsAll();
  const [busy, setBusy] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [expectedEdit, setExpectedEdit] = useState("");
  const [internalEdit, setInternalEdit] = useState("");
  const [receiving, setReceiving] = useState(false);

  useEffect(() => {
    if (!open) { setAsk(null); setEditing(false); setReceiving(false); }
  }, [open]);

  if (!po) return null;

  const viewer = { userId: user?.id, isManagement, hasInventoryAccess };
  const can = poActions(po, viewer);
  const costs = poCosts(po);
  const today = formatManilaDate(new Date(), "yyyy-MM-dd");
  const late = isLate(po, today);
  const lines = po.purchase_order_lines ?? [];
  const lineName = new Map(lines.map((l) => [l.id, l.part_name]));
  const linked = requests.filter((r) => r.po_number === po.po_number && r.kind !== "return");
  const own = !!user?.id && po.created_by === user.id;

  const run = async (label: string, fn: () => Promise<unknown>, done: (res: any) => string) => {
    setBusy(label);
    try {
      const res = await fn();
      refresh();
      toast({ title: done(res) });
      return true;
    } catch (e: any) {
      toast({ title: `Couldn't ${label}`, description: e?.message ?? String(e), variant: "destructive" });
      return false;
    } finally {
      setBusy("");
    }
  };

  const approve = () =>
    run("approve the purchase order", () => approvePo(po.id), (res) => {
      const bits = [`${po.po_number} approved and marked Ordered.`];
      if (res?.new_parts) bits.push(`${res.new_parts} new part${res.new_parts === 1 ? "" : "s"} added as On Order.`);
      if (res?.requests_ordered) bits.push(`${res.requests_ordered} ticket request${res.requests_ordered === 1 ? "" : "s"} marked Ordered.`);
      return bits.join(" ");
    });

  const reasonNeeded = ask === "close" || (ask === "cancel" && po.status === "Ordered") || (ask === "sendBack" && !own);
  const confirmAsk = async () => {
    if (!ask) return;
    if (reasonNeeded && !reason.trim()) {
      toast({ title: "Add a reason", variant: "destructive" });
      return;
    }
    const ok =
      ask === "sendBack"
        ? await run("send it back", () => sendBackPo(po.id, reason.trim()), () => `${po.po_number} sent back to Draft`)
        : ask === "close"
          ? await run("close the purchase order", () => closePo(po.id, reason.trim()), () => `${po.po_number} closed. The rest won't be ordered.`)
          : await run("cancel the purchase order", () => cancelPo(po.id, reason.trim()), () => `${po.po_number} cancelled`);
    if (ok) { setAsk(null); setReason(""); }
  };

  const saveDetails = async () => {
    const ok = await run("save the changes", () => updateOpenPo(po.id, expectedEdit || null, internalEdit), () => "Purchase order updated");
    if (ok) setEditing(false);
  };

  const pdf = async (mode: "download" | "print") => {
    setBusy(mode);
    try {
      const bytes = await generatePurchaseOrderPdf(po);
      if (mode === "download") downloadPdfBytes(bytes, purchaseOrderFilename(po));
      else if (!(await printPdfBytes(bytes, po.po_number))) downloadPdfBytes(bytes, purchaseOrderFilename(po));
    } catch (e: any) {
      toast({ title: "Couldn't make the PDF", description: e?.message ?? String(e), variant: "destructive" });
    } finally {
      setBusy("");
    }
  };

  const spin = (label: string) => busy === label && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />;
  const history: [string, string][] = [
    ["Created", `${po.created_by_name || "—"} · ${when(po.created_at)}`],
    ...(po.submitted_at ? [["Sent for approval", `${po.submitted_by_name || "—"} · ${when(po.submitted_at)}`] as [string, string]] : []),
    ...(po.approved_at ? [["Approved", `${po.approved_by_name || "—"} · ${when(po.approved_at)}`] as [string, string]] : []),
    ...(po.completed_at ? [["Completed", when(po.completed_at)] as [string, string]] : []),
    ...(po.closed_at ? [["Closed", `${po.closed_by_name || "—"} · ${when(po.closed_at)}${po.close_reason ? ` · ${po.close_reason}` : ""}`] as [string, string]] : []),
    ...(po.cancelled_at ? [["Cancelled", `${po.cancelled_by_name || "—"} · ${when(po.cancelled_at)}${po.cancel_reason ? ` · ${po.cancel_reason}` : ""}`] as [string, string]] : []),
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
        <DialogContent className="max-h-[92dvh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2 pr-6">
              <DialogTitle className="font-mono">{po.po_number}</DialogTitle>
              <PoStatusBadge status={po.status} />
              {late && (
                <span className="inline-flex items-center gap-1 rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                  <AlertTriangle className="h-3 w-3" /> Late
                </span>
              )}
            </div>
            <DialogDescription>
              {po.supplier_name} · ordered {formatPoDate(po.order_date)}
              {po.expected_date ? ` · expected ${formatPoDate(po.expected_date)}` : ""}. {PO_STATUS_HINT[po.status as PoStatus]}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-2">
            {can.edit && (
              <Button size="sm" variant="outline" onClick={() => onEdit(po)} disabled={!!busy}>
                <Pencil className="mr-1.5 h-4 w-4" /> Edit
              </Button>
            )}
            {can.submit && (
              <Button size="sm" onClick={() => run("send it for approval", () => submitPo(po.id), () => `${po.po_number} sent for approval`)} disabled={!!busy}>
                {spin("send it for approval") || <Send className="mr-1.5 h-4 w-4" />} Send for approval
              </Button>
            )}
            {can.approve && (
              <Button size="sm" onClick={approve} disabled={!!busy}>
                {spin("approve the purchase order") || <CheckCircle2 className="mr-1.5 h-4 w-4" />} Approve and mark ordered
              </Button>
            )}
            {can.sendBack && (
              <Button size="sm" variant="outline" onClick={() => { setReason(""); setAsk("sendBack"); }} disabled={!!busy}>
                <Undo2 className="mr-1.5 h-4 w-4" /> {own && !can.approve ? "Take back to draft" : "Send back"}
              </Button>
            )}
            {can.receive && (
              <Button size="sm" onClick={() => setReceiving(true)} disabled={!!busy}>
                <PackageCheck className="mr-1.5 h-4 w-4" /> Receive delivery
              </Button>
            )}
            {can.updateDetails && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => { setExpectedEdit((po.expected_date || "").slice(0, 10)); setInternalEdit(po.internal_notes || ""); setEditing(true); }}
                disabled={!!busy}
              >
                <CalendarClock className="mr-1.5 h-4 w-4" /> Expected date and notes
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => pdf("download")} disabled={!!busy}>
              {spin("download") || <Download className="mr-1.5 h-4 w-4" />} PDF
            </Button>
            <Button size="sm" variant="outline" onClick={() => pdf("print")} disabled={!!busy}>
              {spin("print") || <Printer className="mr-1.5 h-4 w-4" />} Print
            </Button>
            {can.close && (
              <Button size="sm" variant="outline" onClick={() => { setReason(""); setAsk("close"); }} disabled={!!busy}>
                <Lock className="mr-1.5 h-4 w-4" /> Close
              </Button>
            )}
            {can.cancel && (
              <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => { setReason(""); setAsk("cancel"); }} disabled={!!busy}>
                <Ban className="mr-1.5 h-4 w-4" /> Cancel order
              </Button>
            )}
          </div>
          {can.approveOwn && (
            <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
              You made this purchase order, so another manager needs to approve it.
            </p>
          )}
          {po.status === "Pending Approval" && !isManagement && (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Waiting for a manager to approve.</p>
          )}
          {(po.status === "Draft" || po.status === "Pending Approval") && (
            <p className="text-[11px] text-muted-foreground">The PDF is marked "Draft · not yet approved" until it's approved.</p>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Estimated", peso(costs.estimated), "Items at the PO prices plus charges"],
              ["Received so far", peso(costs.actual), "What arrived, at the prices paid, plus charges billed"],
              ["Still to receive", peso(costs.outstanding), "Items not here yet plus charges not billed yet"],
              [
                "Price difference",
                `${costs.priceVariance > 0 ? "+" : costs.priceVariance < 0 ? "−" : ""}${peso(Math.abs(costs.priceVariance))}`,
                costs.priceVariance > 0 ? "Paid more than the PO prices" : costs.priceVariance < 0 ? "Paid less than the PO prices" : "Paid the PO prices",
              ],
            ].map(([label, value, hint]) => (
              <div key={label} className="rounded-lg border p-3" title={hint}>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
                <p className="text-[11px] text-muted-foreground">{hint}</p>
              </div>
            ))}
          </div>
          <ReceivedBar received={costs.receivedUnits} ordered={costs.orderedUnits} />

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Part</th>
                  <th className="px-3 py-2 text-right font-medium">Ordered</th>
                  <th className="px-3 py-2 text-right font-medium">Received</th>
                  <th className="px-3 py-2 text-right font-medium">Still expected</th>
                  <th className="px-3 py-2 text-right font-medium">PO price</th>
                  <th className="px-3 py-2 text-right font-medium">Paid (avg)</th>
                  <th className="px-3 py-2 text-right font-medium">Line total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {lines.map((l) => {
                  const avg = (l.received_qty ?? 0) > 0 ? (l.received_cost ?? 0) / (l.received_qty ?? 1) : null;
                  const left = remainingQty(l);
                  return (
                    <tr key={l.id}>
                      <td className="px-3 py-2">
                        <p className="font-medium">{l.part_name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {l.part_id ? <span className="font-mono">{l.part_id}</span> : "New part (added when approved)"}
                          {[l.brand, l.device_model, l.color].filter(Boolean).length > 0 && ` · ${[l.brand, l.device_model, l.color].filter(Boolean).join(" · ")}`}
                        </p>
                        {l.notes && <p className="text-[11px] italic text-muted-foreground">{l.notes}</p>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{l.quantity}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{l.received_qty ?? 0}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums", left > 0 && ["Ordered", "Partially Completed"].includes(po.status) && "font-semibold")}>
                        {po.status === "Closed" && left > 0 ? <span className="text-muted-foreground">{left} not ordered</span> : left}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{peso(l.unit_cost)}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums", avg !== null && avg > l.unit_cost + 0.004 && "text-destructive", avg !== null && avg < l.unit_cost - 0.004 && "text-success")}>
                        {avg === null ? "—" : peso(avg)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{peso(l.quantity * l.unit_cost)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t bg-muted/30 text-xs">
                <tr>
                  <td className="px-3 py-1.5 text-muted-foreground" colSpan={6}>Shipping {peso(po.shipping_fee)} · Tax {peso(po.tax_amount)} · Other {peso(po.other_charges)}</td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{peso(costs.estimated)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Deliveries</h3>
              {(po.purchase_order_receipts ?? []).length === 0 ? (
                <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">Nothing received yet.</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {(po.purchase_order_receipts ?? []).map((r) => (
                    <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-medium">{when(r.received_at)}</span>
                        <span className="tabular-nums">{peso(receiptTotal(r))}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {r.received_by_name || "—"}{r.reference ? ` · ${r.reference}` : ""}
                        {r.shipping_fee + r.tax_amount + r.other_charges > 0 &&
                          ` · charges ${peso(r.shipping_fee + r.tax_amount + r.other_charges)}`}
                      </p>
                      <ul className="text-xs">
                        {(r.purchase_order_receipt_lines ?? []).map((x) => (
                          <li key={x.id}>
                            {x.quantity} × {lineName.get(x.line_id) || x.part_id} @ {peso(x.unit_cost)}
                          </li>
                        ))}
                      </ul>
                      {r.notes && <p className="text-[11px] italic text-muted-foreground">{r.notes}</p>}
                    </li>
                  ))}
                </ul>
              )}

              {linked.length > 0 && (
                <>
                  <h3 className="pt-2 text-sm font-semibold">Ticket requests on this order</h3>
                  <ul className="divide-y rounded-lg border">
                    {linked.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                        <span className="min-w-0">
                          {r.quantity}× {r.part_name || r.part_id}{" "}
                          {r.service_id && (
                            <button
                              type="button"
                              className="font-mono text-xs text-primary hover:underline"
                              onClick={() => navigate(`/manage-client?serviceId=${encodeURIComponent(r.service_id!)}`)}
                            >
                              {r.service_id}
                            </button>
                          )}
                        </span>
                        <RequestStatusBadge status={r.status} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Supplier and shipping</h3>
              <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 rounded-lg border p-3 text-xs">
                <dt className="text-muted-foreground">Supplier</dt><dd className="font-medium">{po.supplier_name}</dd>
                {po.supplier_contact && (<><dt className="text-muted-foreground">Contact</dt><dd>{po.supplier_contact}</dd></>)}
                {po.supplier_phone && (<><dt className="text-muted-foreground">Phone</dt><dd>{po.supplier_phone}</dd></>)}
                {po.supplier_email && (<><dt className="text-muted-foreground">Email</dt><dd className="break-all">{po.supplier_email}</dd></>)}
                {po.supplier_address && (<><dt className="text-muted-foreground">Address</dt><dd className="whitespace-pre-line">{po.supplier_address}</dd></>)}
                <dt className="text-muted-foreground">Requisitioner</dt><dd>{po.requisitioner || "—"}</dd>
                <dt className="text-muted-foreground">Ship via</dt><dd>{po.ship_via || "—"}</dd>
                <dt className="text-muted-foreground">F.O.B.</dt><dd>{po.fob || "—"}</dd>
                <dt className="text-muted-foreground">Terms</dt><dd>{po.shipping_terms || "—"}</dd>
                <dt className="text-muted-foreground">Ship to</dt><dd className="whitespace-pre-line">{po.ship_to || DEFAULT_SHIP_TO}</dd>
              </dl>
              {(po.notes || po.internal_notes) && (
                <div className="space-y-2 rounded-lg border p-3 text-xs">
                  {po.notes && (<p><span className="font-medium">Special instructions (printed): </span><span className="whitespace-pre-line">{po.notes}</span></p>)}
                  {po.internal_notes && (<p><span className="font-medium">Internal notes: </span><span className="whitespace-pre-line">{po.internal_notes}</span></p>)}
                </div>
              )}
              <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 rounded-lg border p-3 text-xs">
                {history.map(([k, v]) => (
                  <Fragment key={k}>
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd>{v}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
          </div>

          <ActivityTimeline serviceId={po.po_number} partsFilter={false} limit={20} />
        </DialogContent>
      </Dialog>

      <Dialog open={!!ask} onOpenChange={(o) => { if (!o && !busy) setAsk(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {ask === "sendBack" ? `Send ${po.po_number} back to Draft` : ask === "close" ? `Close ${po.po_number}` : `Cancel ${po.po_number}`}
            </DialogTitle>
            <DialogDescription>
              {ask === "sendBack"
                ? "It goes back to Draft so it can be changed and sent again."
                : ask === "close"
                  ? `The ${costs.orderedUnits - costs.receivedUnits} item(s) not received won't be ordered. What arrived stays in stock; parts with nothing else on order go back from On Order, and ticket requests still waiting go back to For Ordering.`
                  : po.status === "Ordered"
                    ? "Nothing has arrived, so the whole order is cancelled. Parts go back from On Order and ticket requests go back to For Ordering."
                    : "The purchase order is cancelled. It stays in the list for the record."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="po-reason">Reason{reasonNeeded ? " *" : " (optional)"}</Label>
            <Textarea id="po-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={ask === "close" ? "e.g. Supplier is out of stock on the rest" : "Why?"} />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setAsk(null)} disabled={!!busy}>Back</Button>
            <Button variant={ask === "sendBack" ? "default" : "destructive"} onClick={confirmAsk} disabled={!!busy}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {ask === "sendBack" ? "Send back" : ask === "close" ? "Close purchase order" : "Cancel purchase order"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editing} onOpenChange={(o) => { if (!o && !busy) setEditing(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Expected date and notes</DialogTitle>
            <DialogDescription>Update when the delivery is expected and the internal notes. Items and prices can't change once it's sent.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="po-exp-edit">Expected delivery</Label>
              <Input id="po-exp-edit" type="date" value={expectedEdit} min={po.order_date?.slice(0, 10)} onChange={(e) => setExpectedEdit(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-int-edit">Internal notes</Label>
              <Textarea id="po-int-edit" rows={3} value={internalEdit} onChange={(e) => setInternalEdit(e.target.value)} placeholder="For staff only. Never printed." />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setEditing(false)} disabled={!!busy}>Back</Button>
            <Button onClick={saveDetails} disabled={!!busy}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReceiveDeliveryDialog po={po} open={receiving} onOpenChange={setReceiving} />
    </>
  );
}

export default PurchaseOrderDetailDialog;
