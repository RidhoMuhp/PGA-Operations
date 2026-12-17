import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { createManualPieceworkBatch } from "@/lib/payroll/repository";
import { validateCreateManualPieceworkPayload } from "@/lib/payroll/validation";

export async function POST(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateCreateManualPieceworkPayload(body);
    const batch = await createManualPieceworkBatch(payload, guard.actor);
    return payrollJson({ batch }, 201);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
