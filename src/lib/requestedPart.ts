import { z } from "zod";
import { DEVICE_TYPES } from "./constants";
const text = (max: number) => z.string().trim().max(max);
export const requestedPartSchema = z.object({
  part_id: text(100).min(1, "Part ID / SKU is required").regex(/^[A-Za-z0-9_.-]+$/, "Use letters, numbers, dots, hyphens or underscores for the SKU"),
  part_name: text(200).min(1, "Part name is required"),
  device_type: z.enum(DEVICE_TYPES),
  brand: text(200), device_model: text(200), part_type: text(200), color: text(100),
  quantity: z.coerce.number().finite().int().min(0).max(1_000_000),
  reorder_level: z.coerce.number().finite().int().min(0).max(1_000_000),
  cost_price: z.coerce.number().finite().min(0), selling_price: z.coerce.number().finite().min(0),
  supplier: text(200), location: text(200), notes: text(2000),
  date_ordered: z.string().refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid order date"),
});
export type RequestedPartDetails = z.infer<typeof requestedPartSchema>;
/** All open additions count; returns never hold a repair up. Matches part_request_ticket_flags in Lovable Cloud. */
export function requestTicketFlags(rows: Array<{ kind: string; status: string }>) {
  const additions = rows.filter((r) => r.kind === "request");
  return {
    managed: additions.length > 0,
    waiting: additions.some((r) => ["Requested", "For Ordering", "Ordering", "Received"].includes(r.status)),
    ordered: additions.some((r) => r.status === "Ordered"),
  };
}
