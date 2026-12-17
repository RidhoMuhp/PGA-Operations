import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { runPayrollPeriodCalculation } from "@/lib/payroll/repository";
import { assertUuid } from "@/lib/payroll/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const periodId = assertUuid(id, "ID periode");
    const result = await runPayrollPeriodCalculation(periodId, guard.actor);
    return payrollJson(result);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
