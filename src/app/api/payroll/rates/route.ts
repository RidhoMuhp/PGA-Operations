import {
  PAYROLL_ACCESS_ROLES,
  PAYROLL_MANAGE_RATES_ROLES,
} from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import {
  createPayrollRate,
  listPayrollRatesAndHistory,
} from "@/lib/payroll/repository";
import { validateCreateRatePayload } from "@/lib/payroll/validation";

export async function GET(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const data = await listPayrollRatesAndHistory();
    return payrollJson(data);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}

export async function POST(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_MANAGE_RATES_ROLES);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateCreateRatePayload(body);
    const rate = await createPayrollRate(payload, guard.actor);
    return payrollJson({ rate }, 201);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
