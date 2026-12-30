export class OperationsApiError extends Error {
  readonly details: string[];
  readonly status?: number;

  constructor(message: string, details: string[] = [], status?: number) {
    super(message);
    this.name = "OperationsApiError";
    this.details = details;
    this.status = status;
  }
}

export function extractApiError(
  error: unknown,
  fallback: string,
): { message: string; details: string[] } {
  if (error instanceof OperationsApiError) {
    return {
      message: error.message || fallback,
      details: error.details,
    };
  }
  if (error instanceof Error) {
    return {
      message: error.message || fallback,
      details: [],
    };
  }
  return { message: fallback, details: [] };
}
