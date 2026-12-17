import {
  guardNfcApiRequest,
  handleNfcApiError,
  nfcJson,
} from "@/lib/nfc/apiAccess";
import { listNfcEvents, recordNfcEvent } from "@/lib/nfc/repository";
import { validateRecordNfcEventPayload } from "@/lib/nfc/validation";

export async function GET(request: Request) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? "120");
    const events = await listNfcEvents(Number.isFinite(limit) ? limit : 120);
    return nfcJson({ events });
  } catch (error) {
    return handleNfcApiError(error);
  }
}

export async function POST(request: Request) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateRecordNfcEventPayload(body);
    const event = await recordNfcEvent(payload, guard.actor);
    return nfcJson({ event }, 201);
  } catch (error) {
    return handleNfcApiError(error);
  }
}
