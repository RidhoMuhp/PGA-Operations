import { PAYROLL_ACCESS_ROLES } from "@/lib/authRoles";
import {
  guardPayrollApiRequest,
  handlePayrollApiError,
  payrollJson,
} from "@/lib/payroll/apiAccess";
import {
  getLivePayrollEstimate,
  getTodayWorkDateWita,
} from "@/lib/payroll/repository";

export const dynamic = "force-dynamic";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ESTIMATE_RANGE_DAYS = 93;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed);
}

export async function GET(request: Request) {
  const guard = guardPayrollApiRequest(request, PAYROLL_ACCESS_ROLES);
  if (guard.error) return guard.error;

  try {
    const url = new URL(request.url);
    const todayDate = getTodayWorkDateWita();
    const rawStart = url.searchParams.get("startDate")?.trim() || todayDate;
    const rawEnd = url.searchParams.get("endDate")?.trim() || rawStart;

    if (!isValidIsoDate(rawStart) || !isValidIsoDate(rawEnd)) {
      return payrollJson(
        { error: "Format tanggal tidak valid. Gunakan format YYYY-MM-DD." },
        400,
      );
    }

    if (rawEnd < rawStart) {
      return payrollJson(
        { error: "Tanggal akhir tidak boleh lebih kecil dari tanggal mulai." },
        400,
      );
    }

    const spanDays =
      Math.round(
        (Date.parse(`${rawEnd}T00:00:00Z`) - Date.parse(`${rawStart}T00:00:00Z`)) /
          86_400_000,
      ) + 1;
    if (spanDays > MAX_ESTIMATE_RANGE_DAYS) {
      return payrollJson(
        {
          error: `Rentang tanggal estimasi maksimal ${MAX_ESTIMATE_RANGE_DAYS} hari agar performa tetap cepat.`,
        },
        400,
      );
    }

    const estimate = await getLivePayrollEstimate({
      startDate: rawStart,
      endDate: rawEnd,
    });
    return payrollJson(estimate);
  } catch (error) {
    return handlePayrollApiError(error);
  }
}
