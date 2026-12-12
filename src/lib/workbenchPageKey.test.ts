import { describe, expect, it } from "vitest";
import { workbenchPageKey } from "./workbenchPageKey";
describe("inventory workbench identity", () => {
  it("keeps draft editing on the same mounted inventory page when PO params close", () => {
    expect(workbenchPageKey("/inventory-management?tab=purchase-orders&po=PO-1"))
      .toBe(workbenchPageKey("/inventory-management?tab=purchase-orders"));
  });
  it("keeps different ticket records in distinct page instances", () => {
    expect(workbenchPageKey("/manage-client?serviceId=A"))
      .not.toBe(workbenchPageKey("/manage-client?serviceId=B"));
  });
});
