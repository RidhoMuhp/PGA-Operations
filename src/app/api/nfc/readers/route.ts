import {
  guardNfcApiRequest,
  handleNfcApiError,
  nfcJson,
} from "@/lib/nfc/apiAccess";
import { listNfcReaders, upsertNfcReaderDevice } from "@/lib/nfc/repository";
import { validateUpsertNfcReaderPayload } from "@/lib/nfc/validation";

export async function GET(request: Request) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const readers = await listNfcReaders();
    return nfcJson({ readers });
  } catch (error) {
    return handleNfcApiError(error);
  }
}

export async function POST(request: Request) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateUpsertNfcReaderPayload(body);
    const reader = await upsertNfcReaderDevice(payload, guard.actor);
    return nfcJson({ reader }, 201);
  } catch (error) {
    return handleNfcApiError(error);
  }
}
