export class ApiException extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const badRequest = (m: string, d?: Record<string, unknown>) =>
  new ApiException(400, 'BAD_REQUEST', m, d);
export const unauthorized = (m = 'Unauthorized') =>
  new ApiException(401, 'UNAUTHORIZED', m);
export const forbidden = (m = 'Forbidden') =>
  new ApiException(403, 'FORBIDDEN', m);
export const notFound = (m = 'Not found') =>
  new ApiException(404, 'NOT_FOUND', m);
export const conflict = (m: string) => new ApiException(409, 'CONFLICT', m);
export const unprocessable = (m: string) =>
  new ApiException(422, 'UNPROCESSABLE', m);
export const tooMany = (m: string, retryAfter?: number) =>
  new ApiException(429, 'RATE_LIMITED', m, retryAfter ? { retryAfter } : undefined);
export const unavailable = (m = 'Service unavailable') =>
  new ApiException(503, 'SERVICE_UNAVAILABLE', m);
