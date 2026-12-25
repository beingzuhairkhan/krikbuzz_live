import { BadRequestException, Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { AsyncLocalStorage } from 'async_hooks';

export const REQUEST_ID_HEADER = 'x-request-id';
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

function containsUnsafeMongoKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsUnsafeMongoKey);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value as Record<string, unknown>).some(
    ([key, nested]) =>
      key.startsWith('$') || key.includes('.') || containsUnsafeMongoKey(nested),
  );
}

declare module 'express' {
  interface Request {
    id?: string;
  }
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const header = req.headers[REQUEST_ID_HEADER];
    const requestedId = typeof header === 'string' ? header : '';
    req.id =
      requestedId.length <= 128 && /^[A-Za-z0-9._-]+$/.test(requestedId)
        ? requestedId
        : randomUUID();
    res.setHeader(REQUEST_ID_HEADER, req.id);
    requestContext.run({ requestId: req.id }, () => {
      if (
        [req.body, req.query, req.params].some(containsUnsafeMongoKey)
      ) {
        next(
          new BadRequestException(
            'Mongo operator and dotted keys are not allowed',
          ),
        );
        return;
      }
      next();
    });
  }
}
