import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { getPayrollPeriodDetail } from "@/lib/payroll/repository";
import { assertUuid } from "@/lib/payroll/validation";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const periodId = assertUuid(id, "ID periode");
    const detail = await getPayrollPeriodDetail(periodId);
    return payrollJson(detail);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
