import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { transitionPayrollPeriodStatus } from "@/lib/payroll/repository";
import {
  assertUuid,
  validateTransitionPeriodStatusPayload,
} from "@/lib/payroll/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const periodId = assertUuid(id, "ID periode");
    const body = await request.json();
    const payload = validateTransitionPeriodStatusPayload(body);
    const period = await transitionPayrollPeriodStatus(
      periodId,
      payload,
      guard.actor,
    );
    return payrollJson({ period });
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
