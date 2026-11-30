import { describe, expect, it } from "vitest";
import { fetchPayoutPages } from "./fetchPayoutPages";

describe("payout pagination", () => {
  it("loads older tickets beyond the 1,000-row cap", async () => {
    const all = Array.from({ length: 1251 }, (_, id) => ({ id }));
    const rows = await fetchPayoutPages(() => ({ range: async (from, to) => ({ data: all.slice(from, to + 1), error: null }) }));
    expect(rows.length).toBe(1251);
    expect(rows[1250].id).toBe(1250);
  });
  it("fails closed when a later history page cannot be loaded", async () => {
    await expect(fetchPayoutPages(() => ({ range: async (from) => ({ data: from === 0 ? Array.from({ length: 500 }, (_, id) => id) : null, error: from > 0 ? new Error("History unavailable") : null }) }))).rejects.toThrow("History unavailable");
  });
});