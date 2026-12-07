import { describe, expect, it } from "vitest";
import { DEVICE_TYPES } from "@/lib/constants";
import {
  SPECIAL_CASE_DEPARTMENT,
  SPECIAL_CASE_TECHNICIAN,
  buildTechnicianOptions,
  getDeviceTypesForDepartments,
  resolveTechnicianDepartments,
} from "@/lib/specialCaseTechnician";

const sampleTechs = [
  { name: "Kevin Baunsit", department: "Mobile (Daily Repairs)" },
  { name: "Francis Abesa", department: "Laptop (Daily Repairs)" },
];

describe("Special Cases technician availability", () => {
  it("always includes John Paul Espedido even when absent from the active technician roster", () => {
    const options = buildTechnicianOptions({
      technicians: sampleTechs,
      deviceType: "Mobile (iPhone)",
      specialFirst: true,
    });

    expect(options[0]).toEqual({
      label: SPECIAL_CASE_TECHNICIAN,
      value: SPECIAL_CASE_TECHNICIAN,
      group: SPECIAL_CASE_DEPARTMENT,
    });
    expect(options.map((o) => o.value)).toContain("Kevin Baunsit");
    expect(options.map((o) => o.value)).not.toContain("Francis Abesa");
  });

  it("keeps John Paul Espedido available on every predefined and custom device type", () => {
    for (const deviceType of [...DEVICE_TYPES, "Custom Projector", ""]) {
      const options = buildTechnicianOptions({
        technicians: [],
        deviceType,
        includeUnassigned: true,
      });
      expect(options).toContainEqual({
        label: SPECIAL_CASE_TECHNICIAN,
        value: SPECIAL_CASE_TECHNICIAN,
        group: SPECIAL_CASE_DEPARTMENT,
      });
    }
  });

  it("maps John Paul Espedido to Special Cases when resolving departments on save", () => {
    expect(
      resolveTechnicianDepartments([SPECIAL_CASE_TECHNICIAN, "Kevin Baunsit"], sampleTechs),
    ).toEqual([SPECIAL_CASE_DEPARTMENT, "Mobile (Daily Repairs)"]);
  });

  it("allows all device types when Special Cases is selected", () => {
    const types = getDeviceTypesForDepartments([SPECIAL_CASE_DEPARTMENT]);
    expect(types).toEqual([...DEVICE_TYPES]);
  });
});