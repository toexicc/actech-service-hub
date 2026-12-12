import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { PoReceipt, PurchaseOrder, Supplier } from "@/lib/purchaseOrders";

// Purchase orders are read here and changed only through the po_* database functions, which check who's
// allowed, keep stock and ticket requests in step, and write the PO's history.

const PO_SELECT = "*, purchase_order_lines(*), purchase_order_receipts(*, purchase_order_receipt_lines(*))";
export const PO_QUERY_KEY = ["purchase-orders"] as const;

const n = (v: unknown) => Number(v) || 0;

const normalize = (row: any): PurchaseOrder => ({
  ...row,
  shipping_fee: n(row.shipping_fee),
  tax_amount: n(row.tax_amount),
  other_charges: n(row.other_charges),
  purchase_order_lines: [...(row.purchase_order_lines ?? [])]
    .map((l: any) => ({ ...l, quantity: n(l.quantity), unit_cost: n(l.unit_cost), received_qty: n(l.received_qty), received_cost: n(l.received_cost) }))
    .sort((a: any, b: any) => a.line_no - b.line_no),
  purchase_order_receipts: [...(row.purchase_order_receipts ?? [])]
    .map((r: any): PoReceipt => ({
      ...r,
      shipping_fee: n(r.shipping_fee),
      tax_amount: n(r.tax_amount),
      other_charges: n(r.other_charges),
      purchase_order_receipt_lines: (r.purchase_order_receipt_lines ?? []).map((x: any) => ({ ...x, quantity: n(x.quantity), unit_cost: n(x.unit_cost) })),
    }))
    .sort((a: PoReceipt, b: PoReceipt) => b.received_at.localeCompare(a.received_at)),
});

/** Every purchase order with its items and deliveries, newest first (read past the 1,000-row API cap). */
export const usePurchaseOrders = (enabled = true) =>
  useQuery({
    queryKey: PO_QUERY_KEY,
    enabled,
    queryFn: async (): Promise<PurchaseOrder[]> => {
      const rows: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await (supabase as any)
          .from("purchase_orders")
          .select(PO_SELECT)
          .order("created_at", { ascending: false })
          .order("po_number", { ascending: false })
          .range(from, from + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return rows.map(normalize);
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

export const useSuppliers = (enabled = true) =>
  useQuery({
    queryKey: ["suppliers"],
    enabled,
    queryFn: async (): Promise<Supplier[]> => {
      const { data, error } = await (supabase as any).from("suppliers").select("*").order("name");
      if (error) throw error;
      return (data ?? []) as Supplier[];
    },
    staleTime: 5 * 60_000,
  });

/** After a PO change: POs, suppliers, stock, movements and ticket requests may all have moved. */
export const useRefreshAfterPo = () => {
  const qc = useQueryClient();
  return () => {
    [PO_QUERY_KEY, ["suppliers"], ["inventory"], ["inventoryLogs"], ["stock-movements"], ["part-requests"], ["ticket-summaries"], ["ticket-parts-progress"], ["services"]].forEach(
      (queryKey) => qc.invalidateQueries({ queryKey: queryKey as unknown as string[] }),
    );
  };
};

const rpc = async <T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await (supabase as any).rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

export interface DraftHeader {
  id?: string | null;
  supplier_id?: string | null;
  supplier_name: string;
  supplier_contact?: string;
  supplier_phone?: string;
  supplier_email?: string;
  supplier_address?: string;
  order_date?: string;
  expected_date?: string;
  ship_to?: string;
  requisitioner?: string;
  ship_via?: string;
  fob?: string;
  shipping_terms?: string;
  shipping_fee?: string | number;
  tax_amount?: string | number;
  other_charges?: string | number;
  notes?: string;
  internal_notes?: string;
}

export interface DraftLine {
  part_id: string | null;
  part_name: string;
  device_type?: string;
  brand?: string;
  device_model?: string;
  color?: string;
  quantity: string | number;
  unit_cost: string | number;
  notes?: string;
}

export const savePoDraft = (header: DraftHeader, lines: DraftLine[]) =>
  rpc<{ id: string; po_number: string }>("po_save_draft", { _po: header, _lines: lines });
export const submitPo = (id: string) => rpc("po_submit", { _id: id });
export const approvePo = (id: string) => rpc<{ po_number: string; new_parts: number; requests_ordered: number }>("po_approve", { _id: id });
export const sendBackPo = (id: string, reason: string) => rpc("po_send_back", { _id: id, _reason: reason || null });
export const cancelPo = (id: string, reason: string) => rpc("po_cancel", { _id: id, _reason: reason || null });
export const closePo = (id: string, reason: string) => rpc("po_close", { _id: id, _reason: reason });
export const updateOpenPo = (id: string, expectedDate: string | null, internalNotes: string) =>
  rpc("po_update_open", { _id: id, _expected_date: expectedDate || null, _internal_notes: internalNotes || null });

export interface ReceiveInput {
  id: string;
  /** Made once per delivery form, so a double click or retry doesn't add stock twice. */
  receiptKey: string;
  lines: { line_id: string; quantity: number; unit_cost: number }[];
  reference?: string;
  shippingFee?: number;
  taxAmount?: number;
  otherCharges?: number;
  notes?: string;
}

export const receivePo = (r: ReceiveInput) =>
  rpc<{ duplicate?: boolean; status?: string; units?: number }>("po_receive", {
    _id: r.id,
    _receipt_key: r.receiptKey,
    _lines: r.lines,
    _reference: r.reference || null,
    _shipping_fee: r.shippingFee || 0,
    _tax_amount: r.taxAmount || 0,
    _other_charges: r.otherCharges || 0,
    _notes: r.notes || null,
  });
