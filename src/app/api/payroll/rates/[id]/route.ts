import { PAYROLL_MANAGE_RATES_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { updatePayrollRate } from "@/lib/payroll/repository";
import {
  assertUuid,
  validateUpdateRatePayload,
} from "@/lib/payroll/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardPayrollApiRequest(request, PAYROLL_MANAGE_RATES_ROLES);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const rateId = assertUuid(id, "ID tarif");
    const body = await request.json();
    const payload = validateUpdateRatePayload(body);
    const rate = await updatePayrollRate(rateId, payload, guard.actor);
    return payrollJson({ rate });
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
