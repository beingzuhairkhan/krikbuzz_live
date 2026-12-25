import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiException } from '../errors/api.errors';

@Catch(ApiException)
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: ApiException, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const body: Record<string, unknown> = {
      statusCode: exception.status,
      error: exception.code,
      message: exception.message,
    };
    if (exception.details) Object.assign(body, exception.details);
    if (exception.status === 429 && exception.details?.retryAfter) {
      res.setHeader('Retry-After', String(exception.details.retryAfter));
    }
    res.status(exception.status).json(body);
  }
}

export { HttpException, HttpStatus };
