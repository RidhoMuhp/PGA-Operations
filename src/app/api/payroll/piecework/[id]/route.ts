import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import { deleteManualPieceworkBatch } from "@/lib/payroll/repository";
import { assertUuid } from "@/lib/payroll/validation";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const batchId = assertUuid(id, "ID batch borongan");
    await deleteManualPieceworkBatch(batchId, guard.actor);
    return payrollJson({ ok: true });
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
