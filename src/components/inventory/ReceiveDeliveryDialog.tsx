import { useEffect, useMemo, useState } from "react";
import { Loader2, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { receivePo, useRefreshAfterPo } from "@/hooks/usePurchaseOrders";
import { estimatedCharges, newReceiptKey, poCosts, remainingQty, validateReceipt, type PurchaseOrder } from "@/lib/purchaseOrders";
import { cn } from "@/lib/utils";
import { peso } from "./PurchaseOrderBits";

const isMoney = (v: string) => v.trim() === "" || (Number.isFinite(Number(v)) && Number(v) >= 0);

/**
 * Record what actually arrived. Only the quantities entered here go into stock (through the database's
 * po_receive, which adds them with the normal stock movement log); a second save of the same form is ignored.
 */
export function ReceiveDeliveryDialog({
  po,
  open,
  onOpenChange,
}: {
  po: PurchaseOrder | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const refresh = useRefreshAfterPo();
  const [key, setKey] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [cost, setCost] = useState<Record<string, string>>({});
  const [reference, setReference] = useState("");
  const [shipping, setShipping] = useState("");
  const [tax, setTax] = useState("");
  const [other, setOther] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const lines = useMemo(() => (po?.purchase_order_lines ?? []).filter((l) => remainingQty(l) > 0), [po]);

  useEffect(() => {
    if (!open || !po) return;
    setKey(newReceiptKey());
    setQty({});
    const c: Record<string, string> = {};
    (po.purchase_order_lines ?? []).forEach((l) => { if (l.id) c[l.id] = String(l.unit_cost); });
    setCost(c);
    setReference("");
    setShipping("");
    setTax("");
    setOther("");
    setNotes("");
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, po?.id]);

  if (!po) return null;

  const costs = poCosts(po);
  const chargesLeft = Math.max(0, estimatedCharges(po) - costs.actualCharges);
  const unitsNow = lines.reduce((s, l) => s + (Number(qty[l.id!]) || 0), 0);
  const valueNow = lines.reduce((s, l) => {
    const q = Number(qty[l.id!]) || 0;
    const c = (cost[l.id!] ?? "").trim() === "" ? l.unit_cost : Number(cost[l.id!]) || 0;
    return s + q * c;
  }, 0);
  const chargesNow = [shipping, tax, other].reduce((s, v) => s + (isMoney(v) ? Number(v) || 0 : 0), 0);

  const fillAll = () => {
    const next: Record<string, string> = {};
    lines.forEach((l) => { next[l.id!] = String(remainingQty(l)); });
    setQty(next);
  };

  const submit = async () => {
    const items = lines.map((l) => ({ line: l, quantity: qty[l.id!] ?? "", unitCost: cost[l.id!] ?? "" }));
    const problem =
      validateReceipt(items) ||
      (![shipping, tax, other].every(isMoney) ? "Shipping, tax and other charges must be amounts (0 or more)." : null);
    if (problem) {
      toast({ title: "Check the delivery", description: problem, variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await receivePo({
        id: po.id,
        receiptKey: key,
        lines: items
          .filter((i) => Number(i.quantity) > 0)
          .map((i) => ({
            line_id: i.line.id!,
            quantity: Number(i.quantity),
            unit_cost: String(i.unitCost).trim() === "" ? i.line.unit_cost : Number(i.unitCost),
          })),
        reference: reference.trim(),
        shippingFee: Number(shipping) || 0,
        taxAmount: Number(tax) || 0,
        otherCharges: Number(other) || 0,
        notes: notes.trim(),
      });
      refresh();
      if (res?.duplicate) {
        toast({ title: "Already recorded", description: "This delivery was saved before, so nothing was added twice." });
      } else {
        const units = res?.units ?? unitsNow;
        toast({
          title: `Delivery received on ${po.po_number}`,
          description: `${units} item${units === 1 ? "" : "s"} added to stock. ${res?.status === "Completed" ? "Everything on the order has arrived." : "The rest is still on order."}`,
        });
      }
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Couldn't record the delivery", description: e?.message ?? String(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Receive delivery · {po.po_number}</DialogTitle>
          <DialogDescription>
            Enter only what arrived and was checked. Those quantities go into stock now; anything not entered stays on order.
          </DialogDescription>
        </DialogHeader>

        {lines.length === 0 ? (
          <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">Everything on this purchase order has arrived.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{po.supplier_name}</p>
              <Button type="button" size="sm" variant="outline" onClick={fillAll}>
                Fill in everything still expected
              </Button>
            </div>
            <div className="space-y-2">
              {lines.map((l) => {
                const left = remainingQty(l);
                const q = qty[l.id!] ?? "";
                const c = cost[l.id!] ?? "";
                const tooMany = Number(q) > left;
                const diff = c.trim() !== "" && Number.isFinite(Number(c)) ? Number(c) - l.unit_cost : 0;
                return (
                  <div key={l.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_110px_130px] sm:items-end">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.part_name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {l.part_id ? <span className="font-mono">{l.part_id}</span> : "New part"} · ordered {l.quantity} · received {l.received_qty ?? 0} ·{" "}
                        <span className="font-medium text-foreground">{left} still expected</span>
                      </p>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs" htmlFor={`rq-${l.id}`}>Arrived now</Label>
                      <Input
                        id={`rq-${l.id}`}
                        type="number"
                        min={0}
                        max={left}
                        step={1}
                        inputMode="numeric"
                        placeholder="0"
                        value={q}
                        onChange={(e) => setQty((m) => ({ ...m, [l.id!]: e.target.value }))}
                        className={cn(tooMany && "border-destructive")}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs" htmlFor={`rc-${l.id}`}>Unit cost paid (₱)</Label>
                      <Input
                        id={`rc-${l.id}`}
                        inputMode="decimal"
                        value={c}
                        onChange={(e) => setCost((m) => ({ ...m, [l.id!]: e.target.value }))}
                      />
                    </div>
                    {(tooMany || Math.abs(diff) >= 0.005) && (
                      <p className={cn("text-[11px] sm:col-span-3", tooMany ? "text-destructive" : "text-muted-foreground")}>
                        {tooMany
                          ? `Only ${left} more can be received on this purchase order.`
                          : `${peso(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than the purchase order price of ${peso(l.unit_cost)}.`}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="rcv-ref">Delivery receipt or invoice no.</Label>
                  <Input id="rcv-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. DR-1024" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rcv-notes">Notes</Label>
                  <Textarea id="rcv-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
                </div>
              </div>
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  Charges billed with this delivery. Still expected from the purchase order: {peso(chargesLeft)}.
                </p>
                <div className="grid grid-cols-[1fr_120px] items-center gap-2">
                  <Label htmlFor="rcv-ship" className="text-xs">Shipping (₱)</Label>
                  <Input id="rcv-ship" inputMode="decimal" placeholder="0.00" value={shipping} onChange={(e) => setShipping(e.target.value)} className={cn(!isMoney(shipping) && "border-destructive")} />
                  <Label htmlFor="rcv-tax" className="text-xs">Tax (₱)</Label>
                  <Input id="rcv-tax" inputMode="decimal" placeholder="0.00" value={tax} onChange={(e) => setTax(e.target.value)} className={cn(!isMoney(tax) && "border-destructive")} />
                  <Label htmlFor="rcv-other" className="text-xs">Other (₱)</Label>
                  <Input id="rcv-other" inputMode="decimal" placeholder="0.00" value={other} onChange={(e) => setOther(e.target.value)} className={cn(!isMoney(other) && "border-destructive")} />
                </div>
                <div className="space-y-1 border-t pt-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">{unitsNow} item{unitsNow === 1 ? "" : "s"}</span><span className="tabular-nums">{peso(valueNow)}</span></div>
                  <div className="flex justify-between font-semibold"><span>This delivery</span><span className="tabular-nums">{peso(valueNow + chargesNow)}</span></div>
                </div>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || lines.length === 0 || unitsNow <= 0}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <PackageCheck className="mr-1.5 h-4 w-4" />}
            Receive {unitsNow > 0 ? `${unitsNow} item${unitsNow === 1 ? "" : "s"}` : "delivery"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default ReceiveDeliveryDialog;
