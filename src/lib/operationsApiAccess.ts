import "server-only";

import type { AuthRole } from "@/lib/authRoles";
import {
  getOperationsAuthenticationRequiredResponse,
  isOperationsAuthEnforced,
} from "@/lib/operationsAuth";

export interface OperationsApiAccessOptions {
  allowedRoles?: readonly AuthRole[];
  allowPublicRead?: boolean;
  allowPublicWrite?: boolean;
}

export function getOperationsApiUnavailableResponse(
  request: Request,
  options?: OperationsApiAccessOptions,
): Response | null {
  if (isOperationsAuthEnforced()) {
    const isPublicRead =
      options?.allowPublicRead === true && request.method === "GET";
    const isPublicWrite = options?.allowPublicWrite === true;
    if (!isPublicRead && !isPublicWrite) {
      const authenticationError = getOperationsAuthenticationRequiredResponse(
        request,
        options?.allowedRoles,
      );
      if (authenticationError) return authenticationError;
    }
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
