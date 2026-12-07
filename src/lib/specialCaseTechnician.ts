import { DEVICE_TYPES, DEVICE_TYPES_BY_DEPARTMENT } from "@/lib/constants";

export const SPECIAL_CASE_TECHNICIAN = "John Paul Espedido";
export const SPECIAL_CASE_DEPARTMENT = "Special Cases";

export type TechnicianEntry = { name: string; department: string };
export type TechnicianOption = { label: string; value: string; group: string };

export const isSpecialCaseTechnician = (name?: string | null): boolean =>
  (name ?? "").trim().toLowerCase() === SPECIAL_CASE_TECHNICIAN.toLowerCase();

/** Resolve a technician's department, always mapping the Special Cases tech to Special Cases. */
export const resolveTechnicianDepartment = (
  name: string,
  technicians: readonly TechnicianEntry[],
): string | undefined => {
  if (isSpecialCaseTechnician(name)) return SPECIAL_CASE_DEPARTMENT;
  return technicians.find((t) => t.name === name)?.department;
};

/** Resolve departments for a list of technician names, preserving order and duplicates for multi-tech display. */
export const resolveTechnicianDepartments = (
  names: readonly string[],
  technicians: readonly TechnicianEntry[],
): string[] =>
  names
    .map((name) => resolveTechnicianDepartment(name, technicians))
    .filter((dept): dept is string => Boolean(dept));

/**
 * Build grouped technician MultiSelect options.
 * John Paul Espedido (Special Cases) is always included on every service,
 * regardless of device type, account role, or daily attendance.
 */
export const buildTechnicianOptions = ({
  technicians,
  deviceType,
  assignedNames = [],
  includeUnassigned = false,
  specialFirst = false,
}: {
  technicians: readonly TechnicianEntry[];
  deviceType?: string | null;
  assignedNames?: readonly string[];
  includeUnassigned?: boolean;
  specialFirst?: boolean;
}): TechnicianOption[] => {
  const unassignedOption: TechnicianOption = {
    label: "Unassigned",
    value: "unassigned",
    group: "Status",
  };
  const specialOption: TechnicianOption = {
    label: SPECIAL_CASE_TECHNICIAN,
    value: SPECIAL_CASE_TECHNICIAN,
    group: SPECIAL_CASE_DEPARTMENT,
  };
  const toOption = (tech: TechnicianEntry): TechnicianOption => ({
    label: tech.name,
    value: tech.name,
    group: tech.department,
  });

  const isPredefinedDeviceType = Boolean(
    deviceType && (DEVICE_TYPES as readonly string[]).includes(deviceType),
  );

  const regularTechs = technicians.filter((t) => !isSpecialCaseTechnician(t.name));
  const visibleTechs =
    !deviceType || !isPredefinedDeviceType
      ? regularTechs
      : regularTechs.filter((tech) => {
          if (assignedNames.includes(tech.name)) return true;
          const deptDeviceTypes = DEVICE_TYPES_BY_DEPARTMENT[tech.department];
          return Boolean(deptDeviceTypes && deptDeviceTypes.includes(deviceType));
        });

  const regularOptions = visibleTechs.map(toOption);
  const ordered = specialFirst
    ? [specialOption, ...regularOptions]
    : [...regularOptions, specialOption];

  return includeUnassigned ? [unassignedOption, ...ordered] : ordered;
};

/** Device types allowed for the currently selected technician departments. */
export const getDeviceTypesForDepartments = (departments: readonly string[]): string[] =>
  Array.from(
    new Set(
      departments.flatMap((dept) =>
        dept === SPECIAL_CASE_DEPARTMENT
          ? [...DEVICE_TYPES]
          : DEVICE_TYPES_BY_DEPARTMENT[dept] || [],
      ),
    ),
  );