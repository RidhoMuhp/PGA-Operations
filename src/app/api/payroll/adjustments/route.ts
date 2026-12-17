import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { createPayrollAdjustment } from "@/lib/payroll/repository";
import { validateCreateAdjustmentPayload } from "@/lib/payroll/validation";

export async function POST(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateCreateAdjustmentPayload(body);
    const adjustment = await createPayrollAdjustment(payload, guard.actor);
    return payrollJson({ adjustment }, 201);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
