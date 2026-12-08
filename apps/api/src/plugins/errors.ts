import type { FastifyError, FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { uuidv7, type Problem } from '@khel/core';
import { AppError, ConflictError, problemType, RuleViolationError, type FieldError } from '../lib/errors';

const TITLES: Record<number, string> = {
  400: 'Invalid request',
  401: 'Not signed in',
  403: 'Not allowed',
  404: 'Not found',
  405: 'Method not allowed',
  409: 'Conflict',
  413: 'Request too large',
  415: 'Unsupported media type',
  429: 'Too many requests',
};

/** Every error leaves the API as RFC 9457 problem details with an errorId for support (AGENTS.md §3). */
export const errorsPlugin = fp(async (app: FastifyInstance) => {
  app.setErrorHandler((err: FastifyError | AppError | Error, req, reply) => {
    const errorId = uuidv7();
    let problem: Problem;
    let headers: Record<string, string> | undefined;

    if (hasZodFastifySchemaValidationErrors(err)) {
      const errors: FieldError[] = err.validation.map((v) => ({
        path: `${err.validationContext ?? 'body'}${v.instancePath.replace(/\//g, '.')}`,
        message: v.message ?? 'Invalid value',
      }));
      problem = {
        type: problemType('validation'),
        title: 'Invalid request',
        status: 400,
        detail: 'Some fields are not valid',
        errorId,
        errors,
      };
    } else if (err instanceof AppError) {
      problem = {
        type: problemType(err.slug),
        title: err.title,
        status: err.status,
        detail: err.detail,
        // A stable rule code lets clients explain the refusal and offer the fix (e.g. possible_duplicate).
        ...(err instanceof RuleViolationError || (err instanceof ConflictError && err.code)
          ? { code: err.code }
          : {}),
        errorId,
        errors: err.errors,
      };
      headers = err.headers;
    } else if (isResponseSerializationError(err)) {
      req.log.error({ err, errorId }, 'response did not match its schema');
      problem = {
        type: problemType('internal'),
        title: 'Server error',
        status: 500,
        detail: `Something went wrong. Quote error ID ${errorId}.`,
        errorId,
      };
    } else {
      const status = (err as FastifyError).statusCode ?? 500;
      if (status >= 500) {
        req.log.error({ err, errorId }, 'unhandled error');
        problem = {
          type: problemType('internal'),
          title: 'Server error',
          status: 500,
          detail: `Something went wrong. Quote error ID ${errorId}.`,
          errorId,
        };
      } else {
        problem = {
          type: problemType(`http-${status}`),
          title: TITLES[status] ?? 'Request failed',
          status,
          detail: err.message,
          errorId,
        };
      }
    }
    if (problem.status === 429 && !headers?.['retry-after']) headers = { ...headers, 'retry-after': '60' };
    void reply
      .code(problem.status)
      .headers(headers ?? {})
      .type('application/problem+json')
      .send(problem);
  });

  app.setNotFoundHandler((req, reply) => {
    const problem: Problem = {
      type: problemType('not-found'),
      title: 'Not found',
      status: 404,
      detail: `No route ${req.method} ${req.url}`,
      errorId: uuidv7(),
    };
    void reply.code(404).type('application/problem+json').send(problem);
  });
});
