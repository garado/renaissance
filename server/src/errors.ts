export type ErrorCode =
  | 'bad_request' | 'unauthorized' | 'forbidden' | 'not_found' | 'version_conflict' | 'conflict' | 'internal' | 'bad_gateway';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400, unauthorized: 401, forbidden: 403, not_found: 404,
  version_conflict: 409, conflict: 409, internal: 500, bad_gateway: 502,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }
}

export const notFound = (what: string, id: string) =>
  new ApiError('not_found', `${what} ${id} not found`);
export const badRequest = (message: string, details?: unknown) =>
  new ApiError('bad_request', message, details);
