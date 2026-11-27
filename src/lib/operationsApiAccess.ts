import "server-only";

import { getOperationsAuthenticationRequiredResponse } from "@/lib/operationsAuth";

export function getOperationsApiUnavailableResponse(
  request: Request,
): Response | null {
  if (process.env.NODE_ENV === "production") {
    const authenticationError =
      getOperationsAuthenticationRequiredResponse(request);
    if (authenticationError) return authenticationError;
  }

  const isLocalDevelopment = process.env.NODE_ENV !== "production";
  const isAllowedDeployPreview =
    process.env.OPERATIONS_API_ALLOW_DEPLOY_PREVIEW === "true";
  const isAllowedProtectedProduction =
    process.env.OPERATIONS_API_ALLOW_PROTECTED_PRODUCTION === "true";

  if (isLocalDevelopment || isAllowedDeployPreview || isAllowedProtectedProduction) {
    return null;
  }

  return Response.json(
    { error: "API operasi hanya tersedia saat development lokal atau deploy preview." },
    { status: 404 },
  );
}
