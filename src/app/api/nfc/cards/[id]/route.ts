import {
  guardNfcApiRequest,
  handleNfcApiError,
  nfcJson,
} from "@/lib/nfc/apiAccess";
import { getNfcCardById, updateNfcCard } from "@/lib/nfc/repository";
import {
  assertNfcUuid,
  validateUpdateNfcCardPayload,
} from "@/lib/nfc/validation";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const cardId = assertNfcUuid(id, "ID kartu NFC");
    const card = await getNfcCardById(cardId);
    return nfcJson({ card });
  } catch (error) {
    return handleNfcApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = guardNfcApiRequest(request);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const cardId = assertNfcUuid(id, "ID kartu NFC");
    const body = await request.json();
    const payload = validateUpdateNfcCardPayload(body);
    const card = await updateNfcCard(cardId, payload, guard.actor);
    return nfcJson({ card });
  } catch (error) {
    return handleNfcApiError(error);
  }
}
