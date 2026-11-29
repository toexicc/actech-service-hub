import { describe, it, expect } from "vitest";
import {
  DAY_MS,
  effectiveDays,
  forecastPart,
  monthLabels,
  orderListCsv,
  periodChange,
  repairDemand,
  repairKind,
  sortForecast,
  summarizeUsage,
  trackingStart,
  usageDelta,
  weeklyTotals,
  type UsageMovement,
} from "./inventoryForecast";

const NOW = Date.parse("2026-11-29T04:00:00Z"); // Nov 29, 12 PM Manila
const ago = (days: number) => new Date(NOW - days * DAY_MS).toISOString();
const mv = (p: Partial<UsageMovement>): UsageMovement => ({
  part_id: "LCD-1", part_name: "LCD panel", movement_type: "stock_out", delta: -1, created_at: ago(1), service_id: "AC1", status: "approved", ...p,
});

describe("usage from stock movements", () => {
  it("counts stock-outs and takes back parts returned from tickets", () => {
    expect(usageDelta(mv({ delta: -3 }))).toBe(3);
    expect(usageDelta(mv({ movement_type: "stock_in", delta: 1 }))).toBe(-1);
    expect(usageDelta(mv({ movement_type: "stock_in", delta: 5, service_id: null }))).toBe(0); // stock received
    expect(usageDelta(mv({ status: "rejected", delta: -2 }))).toBe(0);
    expect(usageDelta(mv({ part_id: null }))).toBe(0);
  });

  it("splits the period, the previous period and weeks", () => {
    const u = summarizeUsage(
      [
        mv({ delta: -2, created_at: ago(1) }),
        mv({ delta: -1, created_at: ago(9) }),
        mv({ movement_type: "stock_in", delta: 1, created_at: ago(2) }),
        mv({ delta: -4, created_at: ago(40) }),
        mv({ part_id: "BAT-1", part_name: "Battery", delta: -1, created_at: ago(3) }),
      ],
      { now: NOW, periodDays: 30, weeks: 4 },
    );
    const lcd = u.get("lcd-1")!;
    expect(lcd.used).toBe(2); // 2 + 1 - 1 returned
    expect(lcd.prevUsed).toBe(4);
    expect(lcd.weekly).toEqual([0, 0, 1, 1]);
    expect(u.get("bat-1")!.name).toBe("Battery");
    expect(weeklyTotals(u, 4)).toEqual([0, 0, 1, 2]);
    expect(trackingStart([mv({ created_at: ago(5) }), mv({ created_at: ago(12) })])).toBe(NOW - 12 * DAY_MS);
  });

  it("works rates out over the days actually tracked", () => {
    expect(effectiveDays(30, NOW - 10 * DAY_MS, NOW)).toBe(10);
    expect(effectiveDays(30, NOW - 2 * DAY_MS, NOW)).toBe(7);
    expect(effectiveDays(30, NOW - 90 * DAY_MS, NOW)).toBe(30);
    expect(effectiveDays(30, null, NOW)).toBe(30);
  });

  it("compares with the previous period only when it was fully tracked", () => {
    expect(periodChange(10, 5, 30, NOW - 20 * DAY_MS, NOW)).toBeNull();
    expect(periodChange(10, 5, 30, NOW - 70 * DAY_MS, NOW)).toBe(1);
    expect(periodChange(0, 0, 30, NOW - 70 * DAY_MS, NOW)).toBe(0);
  });
});

describe("order suggestions", () => {
  const settings = { leadTimeDays: 7, coverWeeks: 4 };
  const usage = (used: number) => ({ key: "p", partId: "P", name: "Part", used, prevUsed: 0, weekly: [used], lastUsedAt: ago(1) });
  const input = (p: Partial<Parameters<typeof forecastPart>[0]> = {}) => ({ partId: "P", partName: "Part", onHand: 2, reorderLevel: 0, onOrder: false, waitingQty: 0, ...p });

  it("orders now when stock runs out before a new order would arrive", () => {
    const r = forecastPart(input({ onHand: 2 }), usage(10), settings, 10, null, 1);
    expect(r.perWeek).toBe(7);
    expect(r.flag).toBe("order_now");
    expect(r.suggested).toBe(33); // 1 a day for 7 + 28 days, minus 2 on hand
  });

  it("flags soon, ok and overstock by weeks of stock left", () => {
    expect(forecastPart(input({ onHand: 12 }), usage(10), settings, 10, null, 1).flag).toBe("order_soon");
    expect(forecastPart(input({ onHand: 50 }), usage(10), settings, 10, null, 1).flag).toBe("ok");
    const over = forecastPart(input({ onHand: 200 }), usage(10), settings, 10, null, 1);
    expect(over.flag).toBe("overstock");
    expect(over.suggested).toBe(0);
  });

  it("shows On order instead of asking to order again", () => {
    expect(forecastPart(input({ onHand: 0, onOrder: true }), usage(10), settings, 10, null, 1).flag).toBe("on_order");
  });

  it("adds tickets waiting for the part and keeps the re-order level", () => {
    const waiting = forecastPart(input({ onHand: 50, waitingQty: 2 }), usage(10), settings, 10, null, 1);
    expect(waiting.flag).toBe("order_now");
    expect(waiting.suggested).toBe(2);
    const min = forecastPart(input({ onHand: 0, reorderLevel: 3 }), undefined, settings, 10, null, 1);
    expect(min.flag).toBe("order_now");
    expect(min.suggested).toBe(3);
  });

  it("marks stock with no use as not moving", () => {
    const r = forecastPart(input({ onHand: 5 }), undefined, settings, 10, null, 1);
    expect(r.flag).toBe("not_moving");
    expect(r.suggested).toBe(0);
  });

  it("sorts what to order first and exports the order list", () => {
    const rows = sortForecast([
      forecastPart(input({ partId: "B", partName: "Battery", onHand: 50 }), usage(10), settings, 10, null, 1),
      forecastPart(input({ partId: "L", partName: 'LCD, "OEM"', onHand: 1 }), usage(10), settings, 10, null, 1),
    ]);
    expect(rows[0].partId).toBe("L");
    const csv = orderListCsv(rows).split("\n");
    expect(csv).toHaveLength(2);
    expect(csv[1]).toBe('L,"LCD, ""OEM""",1,10,7,0.1,0,34,Order now');
  });
});

describe("repair demand", () => {
  it("groups replacement services into one repair kind", () => {
    expect(repairKind("Battery Replacement - OEM")).toBe("Battery Replacement");
    expect(repairKind("Battery Replacement (Serialized OEM)")).toBe("Battery Replacement");
    expect(repairKind("LCD Replacement (OEM)")).toBe("LCD / Screen Replacement");
    expect(repairKind("LCD Screen Panel Replacement")).toBe("LCD / Screen Replacement");
    expect(repairKind("USB-C Charging Port Replacement")).toBe("Charging Port Replacement");
    expect(repairKind("SSD Replacement (256GB)")).toBe("SSD Replacement");
    expect(repairKind("Logic Board Repair")).toBeNull();
    expect(repairKind("Internal Cleaning")).toBeNull();
  });

  it("counts approved replacements per kind and device by month", () => {
    const rows = repairDemand(
      [
        { created_at: "2026-11-20T02:00:00Z", approved_services: ["Battery Replacement OEM", "Logic Board Repair"], device: "iPhone 13" },
        { created_at: "2026-11-02T02:00:00Z", approved_services: ["Battery Replacement"], device: "iphone 13" },
        { created_at: "2026-10-15T02:00:00Z", approved_services: ["Battery Replacement - OEM"], device: "iPhone 13" },
        { created_at: "2026-10-15T02:00:00Z", approved_services: ["LCD Panel Replacement"], device: "iPad 9" },
        { created_at: "2026-06-15T02:00:00Z", approved_services: ["LCD Panel Replacement"], device: "iPad 9" },
      ],
      { now: NOW, months: 3 },
    );
    expect(rows[0]).toEqual({ kind: "Battery Replacement", device: "iPhone 13", counts: [0, 1, 2], total: 3 });
    expect(rows[1]).toEqual({ kind: "LCD / Screen Replacement", device: "iPad 9", counts: [0, 1, 0], total: 1 });
    expect(monthLabels(NOW, 3)).toEqual(["Sep", "Oct", "Nov"]);
  });
});
