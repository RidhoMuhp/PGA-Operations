import {
  guardNfcApiRequest,
  handleNfcApiError,
  nfcJson,
} from "@/lib/nfc/apiAccess";
import {
  listNfcStudioOverview,
  registerNfcCard,
} from "@/lib/nfc/repository";
import { validateRegisterNfcCardPayload } from "@/lib/nfc/validation";

export async function GET(request: Request) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const overview = await listNfcStudioOverview();
    return nfcJson(overview);
  } catch (error) {
    return handleNfcApiError(error);
  }
}

export async function POST(request: Request) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const body = await request.json();
    const payload = validateRegisterNfcCardPayload(body);
    const card = await registerNfcCard(payload, guard.actor);
    return nfcJson({ card }, 201);
  } catch (error) {
    return handleNfcApiError(error);
  }
}
