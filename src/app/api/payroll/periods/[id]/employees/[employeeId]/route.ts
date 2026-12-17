import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { getPayrollEmployeeDetail } from "@/lib/payroll/repository";
import { assertNonEmptyText, assertUuid } from "@/lib/payroll/validation";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; employeeId: string }> },
) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const { id, employeeId } = await context.params;
    const periodId = assertUuid(id, "ID periode");
    const empId = assertNonEmptyText(decodeURIComponent(employeeId), "ID karyawan", 64);
    const detail = await getPayrollEmployeeDetail(periodId, empId);
    return payrollJson(detail);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
