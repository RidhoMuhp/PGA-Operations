import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import {
  createPayrollPeriod,
  listPayrollPeriods,
} from "@/lib/payroll/repository";
import { validateCreatePeriodPayload } from "@/lib/payroll/validation";

export async function GET(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const periods = await listPayrollPeriods();
    return payrollJson({ periods });
  } catch (error) {
    return handlePayrollApiError(error);
  }
}

export async function POST(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateCreatePeriodPayload(body);
    const period = await createPayrollPeriod(payload, guard.actor);
    return payrollJson({ period }, 201);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
