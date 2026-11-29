/**
 * Inventory report: how fast parts move and what to order. Pure helpers (tested in inventoryForecast.test.ts).
 *
 * Usage comes from stock movements: units taken out of stock (on tickets, or adjusted out) minus parts
 * returned from tickets. Rejected movements were undone, so they don't count.
 */

export const DAY_MS = 86_400_000;

export interface UsageMovement {
  part_id: string | null;
  part_name: string | null;
  movement_type: string; // stock_in | stock_out | added | removed
  delta: number;
  created_at: string;
  service_id: string | null;
  status: string; // approved | pending | rejected
}

/** Units this movement adds to usage: a stock-out counts, a part returned from a ticket takes it back. */
export const usageDelta = (m: UsageMovement): number => {
  if (m.status === "rejected" || !m.part_id) return 0;
  if (m.movement_type === "stock_out") return Math.max(0, -Number(m.delta || 0));
  if (m.movement_type === "stock_in" && m.service_id) return -Math.max(0, Number(m.delta || 0));
  return 0;
};

export interface PartUsage {
  key: string;
  partId: string;
  name: string;
  /** Units used in the period (the last `periodDays`). */
  used: number;
  /** Units used in the period before it. */
  prevUsed: number;
  /** Units per week, oldest first; the last entry is the most recent 7 days. */
  weekly: number[];
  lastUsedAt: string | null;
}

export const partKey = (id: string | null | undefined) => String(id ?? "").trim().toLowerCase();

/** First day usage was recorded (the oldest stock-out or ticket return), or null without any. */
export const trackingStart = (moves: UsageMovement[]): number | null => {
  let first: number | null = null;
  moves.forEach((m) => {
    if (!usageDelta(m)) return;
    const t = new Date(m.created_at).getTime();
    if (!Number.isNaN(t) && (first === null || t < first)) first = t;
  });
  return first;
};

export const summarizeUsage = (
  moves: UsageMovement[],
  opts: { now: number; periodDays: number; weeks: number },
): Map<string, PartUsage> => {
  const out = new Map<string, PartUsage>();
  const periodStart = opts.now - opts.periodDays * DAY_MS;
  const prevStart = opts.now - 2 * opts.periodDays * DAY_MS;
  moves.forEach((m) => {
    const d = usageDelta(m);
    if (!d) return;
    const t = new Date(m.created_at).getTime();
    if (Number.isNaN(t) || t > opts.now) return;
    const key = partKey(m.part_id);
    let u = out.get(key);
    if (!u) {
      u = { key, partId: String(m.part_id), name: m.part_name || String(m.part_id), used: 0, prevUsed: 0, weekly: Array(opts.weeks).fill(0), lastUsedAt: null };
      out.set(key, u);
    }
    if (m.part_name && (!u.name || u.name === u.partId)) u.name = m.part_name;
    if (t > periodStart) u.used += d;
    else if (t > prevStart) u.prevUsed += d;
    const weeksAgo = Math.floor((opts.now - t) / (7 * DAY_MS));
    if (weeksAgo < opts.weeks) u.weekly[opts.weeks - 1 - weeksAgo] += d;
    if (d > 0 && (!u.lastUsedAt || m.created_at > u.lastUsedAt)) u.lastUsedAt = m.created_at;
  });
  out.forEach((u) => {
    u.used = Math.max(0, u.used);
    u.prevUsed = Math.max(0, u.prevUsed);
    u.weekly = u.weekly.map((n) => Math.max(0, n));
  });
  return out;
};

/** Total units used per week across all parts, oldest first. */
export const weeklyTotals = (usage: Map<string, PartUsage>, weeks: number): number[] => {
  const totals = Array(weeks).fill(0);
  usage.forEach((u) => u.weekly.forEach((n, i) => (totals[i] += n)));
  return totals;
};

/**
 * Days of history the rates are worked out over: the period, or less when usage tracking started later
 * (never under a week, so a few early days don't inflate the rate).
 */
export const effectiveDays = (periodDays: number, start: number | null, now: number): number => {
  if (start === null) return periodDays;
  const tracked = Math.max(0, (now - start) / DAY_MS);
  return Math.max(7, Math.min(periodDays, Math.ceil(tracked)));
};

/** Change against the previous period, or null when there's no full previous period to compare with. */
export const periodChange = (used: number, prevUsed: number, periodDays: number, start: number | null, now: number): number | null => {
  if (start === null || start > now - 2 * periodDays * DAY_MS) return null;
  if (prevUsed === 0) return used > 0 ? null : 0;
  return (used - prevUsed) / prevUsed;
};

export interface ForecastSettings {
  /** Days from ordering until the part arrives. */
  leadTimeDays: number;
  /** Weeks of stock to have after it arrives. */
  coverWeeks: number;
}

export type OrderFlag = "order_now" | "order_soon" | "on_order" | "ok" | "overstock" | "not_moving";

export const ORDER_FLAG_LABEL: Record<OrderFlag, string> = {
  order_now: "Order now",
  order_soon: "Order soon",
  on_order: "On order",
  ok: "OK",
  overstock: "Overstock",
  not_moving: "Not moving",
};

export const ORDER_FLAG_RANK: Record<OrderFlag, number> = {
  order_now: 0,
  order_soon: 1,
  on_order: 2,
  ok: 3,
  overstock: 4,
  not_moving: 5,
};

export interface ForecastInput {
  partId: string;
  partName: string;
  onHand: number;
  reorderLevel: number;
  /** The part is marked On Order (stock already ordered, not arrived). */
  onOrder: boolean;
  /** Units requested for tickets that are waiting to be ordered (For Ordering). */
  waitingQty: number;
}

export interface ForecastRow extends ForecastInput {
  used: number;
  prevUsed: number;
  change: number | null;
  perWeek: number;
  /** Weeks the stock on hand lasts at the current rate; null when it isn't being used. */
  weeksLeft: number | null;
  /** Units to order now to cover the lead time and the cover weeks (plus tickets waiting). */
  suggested: number;
  flag: OrderFlag;
  weekly: number[];
  lastUsedAt: string | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export const forecastPart = (
  p: ForecastInput,
  usage: PartUsage | undefined,
  s: ForecastSettings,
  days: number,
  change: number | null,
  weeks: number,
): ForecastRow => {
  const used = usage?.used ?? 0;
  const perDay = days > 0 ? used / days : 0;
  const perWeek = perDay * 7;
  const onHand = Math.max(0, p.onHand);
  const weeksLeft = perWeek > 0 ? onHand / perWeek : null;
  const target = Math.max(Math.ceil(perDay * (s.leadTimeDays + s.coverWeeks * 7)), p.reorderLevel > 0 ? p.reorderLevel : 0);
  const suggested = Math.max(0, target - onHand) + Math.max(0, p.waitingQty);

  let flag: OrderFlag;
  if (used === 0 && p.waitingQty === 0) {
    flag = onHand === 0 && p.reorderLevel > 0 ? "order_now" : onHand > 0 ? "not_moving" : "ok";
  } else if (p.waitingQty > 0 || onHand === 0 || onHand <= perDay * s.leadTimeDays || (p.reorderLevel > 0 && onHand <= p.reorderLevel)) {
    flag = "order_now";
  } else if (onHand <= perDay * (s.leadTimeDays + 7)) {
    flag = "order_soon";
  } else if (weeksLeft !== null && weeksLeft > 26) {
    flag = "overstock";
  } else {
    flag = "ok";
  }
  if (p.onOrder && (flag === "order_now" || flag === "order_soon")) flag = "on_order";

  return {
    ...p,
    onHand,
    used,
    prevUsed: usage?.prevUsed ?? 0,
    change,
    perWeek: round1(perWeek),
    weeksLeft: weeksLeft === null ? null : round1(weeksLeft),
    suggested: flag === "not_moving" || flag === "overstock" ? 0 : suggested,
    flag,
    weekly: usage?.weekly ?? Array(weeks).fill(0),
    lastUsedAt: usage?.lastUsedAt ?? null,
  };
};

export const sortForecast = (rows: ForecastRow[]) =>
  [...rows].sort((a, b) => ORDER_FLAG_RANK[a.flag] - ORDER_FLAG_RANK[b.flag] || b.used - a.used || b.suggested - a.suggested || a.partName.localeCompare(b.partName));

/** CSV order list (Order now / Order soon with a suggested quantity). */
export const orderListCsv = (rows: ForecastRow[]): string => {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["SKU", "Part", "On hand", "Used (period)", "Per week", "Weeks left", "Tickets waiting", "Suggested order", "Status"];
  const body = rows
    .filter((r) => (r.flag === "order_now" || r.flag === "order_soon") && r.suggested > 0)
    .map((r) => [r.partId, r.partName, r.onHand, r.used, r.perWeek, r.weeksLeft ?? "", r.waitingQty, r.suggested, ORDER_FLAG_LABEL[r.flag]].map(esc).join(","));
  return [head.join(","), ...body].join("\n");
};

/* ------------------------------------------------------------------ repair demand */

/** Services that don't use a stocked part. Only replacements are counted as parts demand. */
const PART_WORDS = /replacement|replace\b/i;

const KIND_ALIASES: [RegExp, string][] = [
  [/^(lcd|screen|display|lcd screen|lcd panel|lcd screen panel|screen panel)( assembly)? replacement$/, "LCD / Screen Replacement"],
  [/^(usb-?c |type-?c )?charging port replacement$/, "Charging Port Replacement"],
  [/^battery replacement$/, "Battery Replacement"],
  [/^(display )?bezel replacement$/, "Bezel Replacement"],
  [/^touch ?screen replacement$/, "Touchscreen Replacement"],
];

/** "Battery Replacement - OEM" / "LCD Replacement (OEM)" / "LCD Panel Replacement" -> one repair kind. */
export const repairKind = (service: string): string | null => {
  let s = String(service ?? "").trim();
  if (!s || !PART_WORDS.test(s)) return null;
  s = s
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s*[-–—]\s*(oem|original|serialized oem|genuine|high copy|copy)\b.*$/i, " ")
    .replace(/\b(oem|original|serialized|genuine)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!s) return null;
  for (const [re, label] of KIND_ALIASES) if (re.test(s)) return label;
  return s.replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\bLcd\b/g, "LCD").replace(/\bSsd\b/g, "SSD").replace(/\bUsb\b/g, "USB");
};

export interface DemandTicket {
  created_at: string;
  approved_services: string[] | null;
  device: string;
}

export interface DemandRow {
  kind: string;
  device: string;
  /** Count per month, oldest first (the last is the current month). */
  counts: number[];
  total: number;
}

const manilaMonth = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 8 * 3600_000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/** Approved replacements per repair kind and device, for the last `months` months (Manila). */
export const repairDemand = (tickets: DemandTicket[], opts: { now: number; months: number }): DemandRow[] => {
  const current = manilaMonth(new Date(opts.now).toISOString());
  const first = current - opts.months + 1;
  const rows = new Map<string, DemandRow & { names: Map<string, number> }>();
  tickets.forEach((t) => {
    const m = manilaMonth(t.created_at);
    if (Number.isNaN(m) || m < first || m > current) return;
    const device = String(t.device ?? "").replace(/\s+/g, " ").trim();
    if (!device) return;
    const kinds = new Set((t.approved_services ?? []).map(repairKind).filter((k): k is string => !!k));
    kinds.forEach((kind) => {
      const key = `${kind}|${device.toLowerCase()}`;
      let r = rows.get(key);
      if (!r) {
        r = { kind, device, counts: Array(opts.months).fill(0), total: 0, names: new Map() };
        rows.set(key, r);
      }
      r.names.set(device, (r.names.get(device) ?? 0) + 1);
      r.counts[m - first] += 1;
      r.total += 1;
    });
  });
  return [...rows.values()]
    .map(({ names, ...r }) => ({ ...r, device: [...names.entries()].sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.total - a.total || a.kind.localeCompare(b.kind));
};

/** Month labels (e.g. "Sep", "Oct", "Nov") for the last `months` months, oldest first. */
export const monthLabels = (now: number, months: number): string[] => {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const current = manilaMonth(new Date(now).toISOString());
  return Array.from({ length: months }, (_, i) => names[(current - months + 1 + i) % 12]);
};
