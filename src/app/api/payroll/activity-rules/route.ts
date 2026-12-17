import { PAYROLL_MANAGE_RATES_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { updatePayrollActivityRule } from "@/lib/payroll/repository";
import { validateUpdateActivityRulePayload } from "@/lib/payroll/validation";

export async function PATCH(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_MANAGE_RATES_ROLES);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateUpdateActivityRulePayload(body);
    const rule = await updatePayrollActivityRule(payload, guard.actor);
    return payrollJson({ rule });
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
