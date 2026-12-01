import { describe, expect, it } from "vitest";
import { isLateTapIn } from "../../supabase/functions/record-attendance/lateness";

describe("kiosk tap-in lateness in Manila", () => {
  it("is on time before and at 10:00 AM", () => {
    expect(isLateTapIn("in", 9, 59)).toBe(false);
    expect(isLateTapIn("in", 10, 0)).toBe(false);
  });

  it("flags 10:01 AM onward as late with no ten-minute grace", () => {
    expect(isLateTapIn("in", 10, 1)).toBe(true);
    expect(isLateTapIn("in", 10, 5)).toBe(true);
    expect(isLateTapIn("in", 10, 10)).toBe(true);
    expect(isLateTapIn("in", 11, 0)).toBe(true);
  });

  it("never flags time-out as a late tap-in", () => {
    expect(isLateTapIn("out", 19, 1)).toBe(false);
  });
});