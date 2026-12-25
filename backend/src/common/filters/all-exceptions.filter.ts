import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiException } from '../errors/api.errors';
import { httpErrors } from '../../observability/metrics';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    if (exception instanceof ApiException) {
      httpErrors.inc({ status: String(exception.status) });
      if (exception.status === 429 && exception.details?.retryAfter) {
        res.setHeader('Retry-After', String(exception.details.retryAfter));
      }
      res.status(exception.status).json({
        statusCode: exception.status,
        error: exception.code,
        message: exception.message,
        requestId: req.id,
        ...(exception.details ? { details: exception.details } : {}),
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      httpErrors.inc({ status: String(status) });
      const body = exception.getResponse();
      const responseBody =
        typeof body === 'string' ? { message: body } : (body as Record<string, unknown>);
      const retryAfter = responseBody.retryAfter;
      if (status === 429 && retryAfter !== undefined) {
        res.setHeader('Retry-After', String(retryAfter));
      }
      res.status(status).json({
        statusCode: status,
        error: responseBody.error ?? exception.name,
        message:
          (Array.isArray(body) ? body : responseBody.message) ??
          exception.message,
        requestId: req.id,
      });
      return;
    }

    const isMongoDup =
      typeof exception === 'object' &&
      exception !== null &&
      (exception as { code?: number }).code === 11000;
    if (isMongoDup) {
      httpErrors.inc({ status: '409' });
      res.status(409).json({
        statusCode: 409,
        error: 'CONFLICT',
        message: 'Resource already exists',
        requestId: req.id,
      });
      return;
    }

    const transactionSupportUnavailable =
      exception instanceof Error &&
      exception.message.includes(
        'Transaction numbers are only allowed on a replica set member or mongos',
      );
    const isDatabaseUnavailable =
      exception instanceof Error &&
      (/Mongo(Network|ServerSelection|Timeout)|MongooseServerSelection/.test(
        exception.name,
      ) ||
        transactionSupportUnavailable);
    if (isDatabaseUnavailable) {
      httpErrors.inc({ status: '503' });
      res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'SERVICE_UNAVAILABLE',
        message: transactionSupportUnavailable
          ? 'Database replica set required for this operation'
          : 'Database unavailable',
        requestId: req.id,
      });
      return;
    }

    this.logger.error(`Unhandled exception on ${req.method}`);
    httpErrors.inc({ status: '500' });
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
      requestId: req.id,
    });
  }
}
