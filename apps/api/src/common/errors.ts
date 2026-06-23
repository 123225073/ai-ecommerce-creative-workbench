export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (message = "Resource not found") =>
  new ApiError("NOT_FOUND", message, 404);

export const badRequest = (message: string, details?: unknown) =>
  new ApiError("BAD_REQUEST", message, 400, details);

export const moduleDisabled = (moduleName: string) =>
  new ApiError("MODULE_DISABLED", `${moduleName} module is disabled`, 403);

