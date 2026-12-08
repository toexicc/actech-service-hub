import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useInventory, type InventoryItem } from "@/hooks/useInventory";
import { savePoDraft, submitPo, useRefreshAfterPo, useSuppliers } from "@/hooks/usePurchaseOrders";
import { DEVICE_TYPES } from "@/lib/constants";
import { matchesPartSearch } from "@/lib/partRequests";
import {
  DEFAULT_SHIP_TO,
  formatPoDate,
  itemsSubtotal,
  onOrderByPart,
  priceHistory,
  validateDraft,
  type PrefillItem,
  type PurchaseOrder,
} from "@/lib/purchaseOrders";
import { formatManilaDate } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import { peso } from "./PurchaseOrderBits";

interface FormLine {
  key: string;
  part_id: string | null;
  part_name: string;
  device_type: string;
  brand: string;
  device_model: string;
  color: string;
  quantity: string;
  unit_cost: string;
  notes: string;
}

let seq = 0;
const blankLine = (): FormLine => ({
  key: `line-${++seq}`, part_id: null, part_name: "", device_type: "", brand: "", device_model: "", color: "", quantity: "1", unit_cost: "", notes: "",
});

const SHIP_VIA = ["Supplier delivery", "Courier", "Pick up"];
const FOB = ["Destination", "Shipping point"];
const TERMS = ["Cash on delivery", "Paid before delivery", "Net 30"];

const isMoney = (v: string) => v.trim() === "" || (Number.isFinite(Number(v)) && Number(v) >= 0);
const amount = (v: string) => (isMoney(v) ? Number(v) || 0 : 0);

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A draft to edit. Leave empty for a new purchase order. */
  po?: PurchaseOrder | null;
  /** Items to start a new purchase order with (order suggestions, parts tickets are waiting for). */
  prefill?: PrefillItem[] | null;
  /** Every purchase order, for prices paid before and what's already on order. */
  pos: PurchaseOrder[];
  onSaved?: (saved: { id: string; po_number: string; submitted: boolean }) => void;
}

export function PurchaseOrderFormDialog({ open, onOpenChange, po, prefill, pos, onSaved }: Props) {
  const { toast } = useToast();
  const { profile } = useAuth();
  const { data: items = [] } = useInventory();
  const { data: suppliers = [] } = useSuppliers(open);
  const refresh = useRefreshAfterPo();

  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [expected, setExpected] = useState("");
  const [requisitioner, setRequisitioner] = useState("");
  const [shipVia, setShipVia] = useState("");
  const [fob, setFob] = useState("");
  const [terms, setTerms] = useState("");
  const [shipTo, setShipTo] = useState("");
  const [shipping, setShipping] = useState("");
  const [tax, setTax] = useState("");
  const [other, setOther] = useState("");
  const [notes, setNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [rows, setRows] = useState<FormLine[]>([blankLine()]);
  const [busy, setBusy] = useState<"" | "draft" | "submit">("");

  const byPart = useMemo(() => {
    const m = new Map<string, InventoryItem>();
    items.forEach((i) => m.set(i.partId.toLowerCase(), i));
    return m;
  }, [items]);
  const paid = useMemo(() => priceHistory(pos), [pos]);
  const onOrder = useMemo(() => onOrderByPart(pos), [pos]);

  // Saved suppliers first, then supplier names already on parts (from the old sheet).
  const supplierNames = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    [...suppliers.map((s) => s.name), ...items.map((i) => i.supplier || "")].forEach((n) => {
      const k = n.trim().toLowerCase();
      if (k && !seen.has(k)) { seen.add(k); out.push(n.trim()); }
    });
    return out;
  }, [suppliers, items]);

  const fromPart = (i: InventoryItem, base: FormLine, qty?: number, cost?: number): FormLine => {
    const last = paid.get(i.partId.toLowerCase())?.[0];
    const unit = cost ?? last?.unitCost ?? (Number(i.costPerUnit) || 0);
    return {
      ...base,
      part_id: i.partId,
      part_name: i.partName,
      device_type: i.deviceType || "",
      brand: i.brand || "",
      device_model: i.model || "",
      color: i.color || "",
      quantity: qty ? String(qty) : base.quantity,
      unit_cost: unit > 0 ? String(unit) : "",
    };
  };

  // Fill the form each time it opens.
  useEffect(() => {
    if (!open) return;
    const today = formatManilaDate(new Date(), "yyyy-MM-dd");
    if (po) {
      setSupplierId(po.supplier_id);
      setSupplierName(po.supplier_name || "");
      setContact(po.supplier_contact || "");
      setPhone(po.supplier_phone || "");
      setEmail(po.supplier_email || "");
      setAddress(po.supplier_address || "");
      setOrderDate((po.order_date || today).slice(0, 10));
      setExpected((po.expected_date || "").slice(0, 10));
      setRequisitioner(po.requisitioner || "");
      setShipVia(po.ship_via || "");
      setFob(po.fob || "");
      setTerms(po.shipping_terms || "");
      setShipTo(po.ship_to || "");
      setShipping(po.shipping_fee ? String(po.shipping_fee) : "");
      setTax(po.tax_amount ? String(po.tax_amount) : "");
      setOther(po.other_charges ? String(po.other_charges) : "");
      setNotes(po.notes || "");
      setInternalNotes(po.internal_notes || "");
      const lines = (po.purchase_order_lines ?? []).map((l) => ({
        ...blankLine(),
        part_id: l.part_id,
        part_name: l.part_name,
        device_type: l.device_type || "",
        brand: l.brand || "",
        device_model: l.device_model || "",
        color: l.color || "",
        quantity: String(l.quantity),
        unit_cost: l.unit_cost ? String(l.unit_cost) : "",
        notes: l.notes || "",
      }));
      setRows(lines.length ? lines : [blankLine()]);
    } else {
      setSupplierId(null);
      setSupplierName("");
      setContact("");
      setPhone("");
      setEmail("");
      setAddress("");
      setOrderDate(today);
      setExpected("");
      setRequisitioner(profile?.name || "");
      setShipVia("");
      setFob("");
      setTerms("");
      setShipTo("");
      setShipping("");
      setTax("");
      setOther("");
      setNotes("");
      setInternalNotes("");
      const start = (prefill ?? [])
        .filter((p) => p.quantity > 0)
        .map((p) => {
          const item = p.partId ? byPart.get(p.partId.toLowerCase()) : undefined;
          const qty = Math.ceil(p.quantity);
          if (item) return fromPart(item, blankLine(), qty, p.unitCost);
          return { ...blankLine(), part_name: p.partName, quantity: String(qty), unit_cost: p.unitCost ? String(p.unitCost) : "" };
        });
      setRows(start.length ? start : [blankLine()]);
      // Parts that all come from one supplier: start with that supplier.
      const sups = new Set(start.map((r) => (r.part_id ? byPart.get(r.part_id.toLowerCase())?.supplier?.trim() : "") || "").filter(Boolean));
      if (sups.size === 1) pickSupplierName([...sups][0]);
    }
    setBusy("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, po?.id]);

  const pickSupplierName = (value: string) => {
    setSupplierName(value);
    const match = suppliers.find((s) => s.name.trim().toLowerCase() === value.trim().toLowerCase());
    if (match) {
      if (match.id !== supplierId) {
        setSupplierId(match.id);
        setContact(match.contact_person || "");
        setPhone(match.phone || "");
        setEmail(match.email || "");
        setAddress(match.address || "");
      }
    } else if (supplierId) {
      setSupplierId(null);
    }
  };

  const update = (key: string, patch: Partial<FormLine>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: string) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [blankLine()]));
  const pick = (key: string, item: InventoryItem) => {
    if (rows.some((r) => r.key !== key && r.part_id?.toLowerCase() === item.partId.toLowerCase())) {
      toast({ title: `${item.partId} is already on this purchase order`, description: "Change the quantity on that row instead." });
      return;
    }
    setRows((rs) => rs.map((r) => (r.key === key ? fromPart(item, r) : r)));
    if (!supplierName.trim() && item.supplier?.trim()) pickSupplierName(item.supplier.trim());
  };

  const filled = rows.filter((r) => r.part_name.trim() || r.part_id);
  const subtotal = itemsSubtotal(filled.map((r) => ({ quantity: Number(r.quantity) || 0, unit_cost: amount(r.unit_cost) })));
  const charges = amount(shipping) + amount(tax) + amount(other);

  const save = async (submit: boolean) => {
    const problem =
      validateDraft(supplierName, rows) ||
      (![shipping, tax, other].every(isMoney) ? "Shipping, tax and other charges must be amounts (0 or more)." : null) ||
      (expected && orderDate && expected < orderDate ? "The expected delivery date is before the order date." : null);
    if (problem) {
      toast({ title: "Check the purchase order", description: problem, variant: "destructive" });
      return;
    }
    setBusy(submit ? "submit" : "draft");
    let saved: { id: string; po_number: string } | null = null;
    try {
      saved = await savePoDraft(
        {
          id: po?.id ?? null,
          supplier_id: supplierId,
          supplier_name: supplierName.trim(),
          supplier_contact: contact,
          supplier_phone: phone,
          supplier_email: email,
          supplier_address: address,
          order_date: orderDate,
          expected_date: expected,
          ship_to: shipTo,
          requisitioner,
          ship_via: shipVia,
          fob,
          shipping_terms: terms,
          shipping_fee: amount(shipping),
          tax_amount: amount(tax),
          other_charges: amount(other),
          notes,
          internal_notes: internalNotes,
        },
        filled.map((r) => ({
          part_id: r.part_id,
          part_name: r.part_name.trim(),
          device_type: r.device_type,
          brand: r.brand,
          device_model: r.device_model,
          color: r.color,
          quantity: Number(r.quantity),
          unit_cost: amount(r.unit_cost),
          notes: r.notes,
        })),
      );
    } catch (e: any) {
      toast({ title: "Couldn't save the purchase order", description: e?.message ?? String(e), variant: "destructive" });
      setBusy("");
      return;
    }
    let submitted = false;
    if (submit) {
      try {
        await submitPo(saved.id);
        submitted = true;
      } catch (e: any) {
        toast({
          title: `${saved.po_number} was saved as a draft`,
          description: `It couldn't be sent for approval: ${e?.message ?? e}`,
          variant: "destructive",
        });
      }
    }
    refresh();
    if (!submit || submitted) {
      toast({
        title: submitted ? `${saved.po_number} sent for approval` : `${saved.po_number} saved as a draft`,
        description: submitted ? "A manager other than you needs to approve it before it's ordered." : "Send it for approval when it's ready.",
      });
    }
    setBusy("");
    onSaved?.({ ...saved, submitted });
    onOpenChange(false);
  };

  const matchedSupplier = !!supplierId;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[92dvh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{po ? `Edit ${po.po_number}` : "New purchase order"}</DialogTitle>
          <DialogDescription>
            Pick parts from the parts list or type new ones. Stock only changes when a delivery is received; parts that
            aren't in the list yet are added as On Order when the purchase order is approved.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          <section className="space-y-3 rounded-lg bg-muted/40 p-3 sm:p-4">
            <h3 className="text-sm font-semibold">Supplier</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="po-supplier">Supplier *</Label>
                <Input
                  id="po-supplier"
                  list="po-supplier-list"
                  value={supplierName}
                  onChange={(e) => pickSupplierName(e.target.value)}
                  placeholder="Pick a saved supplier or type a new one"
                />
                <datalist id="po-supplier-list">
                  {supplierNames.map((n) => <option key={n} value={n} />)}
                </datalist>
                {supplierName.trim() && (
                  <p className="text-[11px] text-muted-foreground">
                    {matchedSupplier ? "Saved supplier. Changes to the details below update it." : "New supplier. It's saved for next time."}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-contact">Contact person</Label>
                <Input id="po-contact" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Optional" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-phone">Phone</Label>
                <Input id="po-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Optional" inputMode="tel" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-email">Email</Label>
                <Input id="po-email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Optional" inputMode="email" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="po-address">Address</Label>
                <Textarea id="po-address" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Optional" />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Order details</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="po-date">Order date *</Label>
                <Input id="po-date" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-expected">Expected delivery</Label>
                <Input id="po-expected" type="date" value={expected} min={orderDate || undefined} onChange={(e) => setExpected(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-req">Requisitioner</Label>
                <Input id="po-req" value={requisitioner} onChange={(e) => setRequisitioner(e.target.value)} placeholder="Who the supplier contacts" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-via">Ship via</Label>
                <Input id="po-via" list="po-via-list" value={shipVia} onChange={(e) => setShipVia(e.target.value)} placeholder="Optional" />
                <datalist id="po-via-list">{SHIP_VIA.map((v) => <option key={v} value={v} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-fob">F.O.B.</Label>
                <Input id="po-fob" list="po-fob-list" value={fob} onChange={(e) => setFob(e.target.value)} placeholder="Optional" />
                <datalist id="po-fob-list">{FOB.map((v) => <option key={v} value={v} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-terms">Shipping terms</Label>
                <Input id="po-terms" list="po-terms-list" value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="Optional" />
                <datalist id="po-terms-list">{TERMS.map((v) => <option key={v} value={v} />)}</datalist>
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="po-shipto">Ship to</Label>
                <Textarea id="po-shipto" rows={2} value={shipTo} onChange={(e) => setShipTo(e.target.value)} placeholder={`Leave empty for the shop:\n${DEFAULT_SHIP_TO.split("\n").slice(0, 2).join(", ")}`} />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Items</h3>
              <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, blankLine()])}>
                <Plus className="mr-1 h-4 w-4" /> Add item
              </Button>
            </div>
            {rows.map((r, idx) => {
              const item = r.part_id ? byPart.get(r.part_id.toLowerCase()) : undefined;
              const last = r.part_id ? paid.get(r.part_id.toLowerCase())?.[0] : undefined;
              const ordered = r.part_id ? onOrder.get(r.part_id.toLowerCase()) : undefined;
              const otherOrders = ordered?.pos.filter((x) => x.id !== po?.id) ?? [];
              const total = (Number(r.quantity) || 0) * amount(r.unit_cost);
              return (
                <div key={r.key} className="space-y-2 rounded-lg border p-3">
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_84px_120px_112px_auto] sm:items-end">
                    <div className="space-y-1">
                      <Label className="text-xs">Part {idx + 1} *</Label>
                      {r.part_id ? (
                        <div className="flex h-10 items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 text-sm">
                          <span className="min-w-0 truncate">
                            {r.part_name} <span className="font-mono text-[11px] text-muted-foreground">{r.part_id}</span>
                          </span>
                          <button
                            type="button"
                            className="shrink-0 text-xs text-primary hover:underline"
                            onClick={() => update(r.key, { ...blankLine(), key: r.key, quantity: r.quantity })}
                          >
                            Change
                          </button>
                        </div>
                      ) : (
                        <PartSearch items={items} value={r.part_name} onType={(v) => update(r.key, { part_name: v })} onPick={(i) => pick(r.key, i)} />
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Qty *</Label>
                      <Input type="number" min={1} step={1} inputMode="numeric" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Unit cost (₱)</Label>
                      <Input inputMode="decimal" value={r.unit_cost} onChange={(e) => update(r.key, { unit_cost: e.target.value })} placeholder="0.00" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Total</Label>
                      <p className="flex h-10 items-center justify-end text-sm font-medium tabular-nums">{peso(total)}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      onClick={() => remove(r.key)}
                      aria-label={`Remove part ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  {r.part_id ? (
                    <p className="text-[11px] text-muted-foreground">
                      {[item?.brand, item?.model, item?.color].filter(Boolean).join(" · ")}
                      {item ? `${item.brand || item.model || item.color ? " · " : ""}${item.quantity} on hand` : " · Not found in the parts list"}
                      {last ? ` · last paid ${peso(last.unitCost)} on ${formatManilaDate(last.receivedAt, "MMM d")} (${last.supplier})` : ""}
                      {otherOrders.length > 0 && (
                        <span className="text-warning">
                          {" · "}already on order: {otherOrders.map((x) => `${x.remaining} on ${x.po_number}`).join(", ")}
                        </span>
                      )}
                    </p>
                  ) : r.part_name.trim() ? (
                    <div className="space-y-2">
                      <p className="text-[11px] text-muted-foreground">New part. It's added to the parts list as On Order (0 in stock) when this purchase order is approved.</p>
                      <div className="grid gap-2 sm:grid-cols-4">
                        <Select value={r.device_type || undefined} onValueChange={(v) => update(r.key, { device_type: v })}>
                          <SelectTrigger aria-label="Device type"><SelectValue placeholder="Device type" /></SelectTrigger>
                          <SelectContent>
                            {DEVICE_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Input aria-label="Brand" placeholder="Brand" value={r.brand} onChange={(e) => update(r.key, { brand: e.target.value })} />
                        <Input aria-label="Model" placeholder="Model" value={r.device_model} onChange={(e) => update(r.key, { device_model: e.target.value })} />
                        <Input aria-label="Color" placeholder="Color" value={r.color} onChange={(e) => update(r.key, { color: e.target.value })} />
                      </div>
                    </div>
                  ) : null}

                  {(r.part_id || r.part_name.trim()) && (
                    <Input
                      className="h-8 text-xs"
                      aria-label="Note for the supplier"
                      placeholder="Note for the supplier (optional, printed under the item)"
                      value={r.notes}
                      onChange={(e) => update(r.key, { notes: e.target.value })}
                    />
                  )}
                </div>
              );
            })}
          </section>

          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="po-notes">Comments or special instructions</Label>
                <Textarea id="po-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Printed on the purchase order for the supplier" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-internal">Internal notes</Label>
                <Textarea id="po-internal" rows={2} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} placeholder="For staff only. Never printed." />
              </div>
            </div>
            <div className="space-y-2 rounded-lg border p-3">
              <div className="grid grid-cols-[1fr_120px] items-center gap-2">
                <Label htmlFor="po-shipping" className="text-xs">Shipping (₱)</Label>
                <Input id="po-shipping" inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} placeholder="0.00" className={cn(!isMoney(shipping) && "border-destructive")} />
                <Label htmlFor="po-tax" className="text-xs">Tax (₱)</Label>
                <Input id="po-tax" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} placeholder="0.00" className={cn(!isMoney(tax) && "border-destructive")} />
                <Label htmlFor="po-other" className="text-xs">Other charges (₱)</Label>
                <Input id="po-other" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="0.00" className={cn(!isMoney(other) && "border-destructive")} />
              </div>
              <div className="space-y-1 border-t pt-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Items</span><span className="tabular-nums">{peso(subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Charges</span><span className="tabular-nums">{peso(charges)}</span></div>
                <div className="flex justify-between font-semibold"><span>Estimated total</span><span className="tabular-nums">{peso(subtotal + charges)}</span></div>
              </div>
            </div>
          </section>
          {po && <p className="text-[11px] text-muted-foreground">Created by {po.created_by_name || "—"} on {formatPoDate(po.created_at)}.</p>}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={!!busy}>
            Cancel
          </Button>
          <Button variant="outline" onClick={() => save(false)} disabled={!!busy}>
            {busy === "draft" && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Save draft
          </Button>
          <Button onClick={() => save(true)} disabled={!!busy}>
            {busy === "submit" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
            Save & send for approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Search the parts list as you type; typing a name that isn't picked makes it a new part. */
function PartSearch({
  items,
  value,
  onType,
  onPick,
}: {
  items: InventoryItem[];
  value: string;
  onType: (v: string) => void;
  onPick: (item: InventoryItem) => void;
}) {
  const [show, setShow] = useState(false);
  const matches = useMemo(() => {
    if (value.trim().length < 2) return [];
    return items
      .filter((i) => matchesPartSearch([i.partId, i.partName, i.brand, i.model, i.color, i.deviceType], value))
      .slice(0, 8);
  }, [items, value]);
  return (
    <div className="relative">
      <Input
        value={value}
        onChange={(e) => { onType(e.target.value); setShow(true); }}
        onFocus={() => setShow(true)}
        onBlur={() => setTimeout(() => setShow(false), 150)}
        placeholder="Search the parts list or type a new part"
        aria-label="Part"
        autoComplete="off"
      />
      {show && matches.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md" role="listbox">
          {matches.map((i) => (
            <li key={i.partId}>
              <button
                type="button"
                className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onPick(i); setShow(false); }}
              >
                <span className="font-medium">{i.partName}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {[i.partId, i.brand, i.model, i.color].filter(Boolean).join(" · ")} · {i.quantity} on hand
                  {i.storedStatus === "On Order" ? " · On Order" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default PurchaseOrderFormDialog;
