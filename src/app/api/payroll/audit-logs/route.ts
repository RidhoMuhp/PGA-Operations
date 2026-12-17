import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { listPayrollAuditLogs } from "@/lib/payroll/repository";

export async function GET(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") ?? "150");
    const logs = await listPayrollAuditLogs(
      Number.isFinite(rawLimit) ? rawLimit : 150,
    );
    return payrollJson({ logs });
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
