import type { StaffAttendanceDivision } from "@/types/operations";

/**
 * Maps the employee roster role to its dedicated non-production attendance division.
 * Matching both Indonesian and English labels allows existing roster naming variations.
 */
export function getStaffAttendanceDivision(
  role: string,
): StaffAttendanceDivision | null {
  const normalizedRole = role.trim().toLocaleLowerCase();

  if (normalizedRole.includes("gudang") || normalizedRole.includes("warehouse")) {
    return "warehouse";
  }
  if (
    normalizedRole.includes("kebersihan") ||
    normalizedRole.includes("cleaning")
  ) {
    return "cleaning";
  }

  return null;
}
