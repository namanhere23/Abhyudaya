/** Errors thrown by services; the error plugin renders them as RFC 9457 problem details. */
export interface FieldError {
  path: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly slug: string,
    readonly title: string,
    detail?: string,
    readonly errors?: FieldError[],
    readonly headers?: Record<string, string>,
  ) {
    super(detail ?? title);
  }
  get detail(): string | undefined {
    return this.message === this.title ? undefined : this.message;
  }
}

export class ValidationError extends AppError {
  constructor(detail: string, errors?: FieldError[]) {
    super(400, 'validation', 'Invalid request', detail, errors);
  }
}
/** A business rule refused the write (422). `code` is stable so clients can explain and offer a fix. */
export class RuleViolationError extends AppError {
  constructor(
    readonly code: string,
    detail: string,
    errors?: FieldError[],
  ) {
    super(422, 'rule-violation', 'Not accepted', detail, errors);
  }
}
export class UnauthorizedError extends AppError {
  constructor(detail = 'Sign in to continue') {
    super(401, 'unauthorized', 'Not signed in', detail);
  }
}
export class ForbiddenError extends AppError {
  constructor(detail = 'Your role does not allow this action') {
    super(403, 'forbidden', 'Not allowed', detail);
  }
}
/** Also used for records outside the caller's scope, so their existence is not revealed. */
export class NotFoundError extends AppError {
  constructor(what = 'Record') {
    super(404, 'not-found', 'Not found', `${what} not found`);
  }
}
export class ConflictError extends AppError {
  /** `code`: a stable reason clients can act on (e.g. stale_correction). */
  constructor(
    detail: string,
    readonly code?: string,
  ) {
    super(409, 'conflict', 'Conflict', detail);
  }
}
export class PreconditionFailedError extends AppError {
  constructor(detail = 'The record changed since you loaded it') {
    super(412, 'precondition-failed', 'Precondition failed', detail);
  }
}
export class TooManyRequestsError extends AppError {
  constructor(retryAfterSeconds?: number) {
    super(
      429,
      'rate-limited',
      'Too many requests',
      'Please wait before trying again',
      undefined,
      retryAfterSeconds ? { 'retry-after': String(retryAfterSeconds) } : undefined,
    );
  }
}

export const problemType = (slug: string): string => `/problems/${slug}`;
