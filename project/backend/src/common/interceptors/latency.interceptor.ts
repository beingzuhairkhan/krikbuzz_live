import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Response } from 'express';

@Injectable()
export class LatencyInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const start = Date.now();
    const http = ctx.switchToHttp();
    return next.handle().pipe(
      tap({
        next: () => {
          const res = http.getResponse<Response>();
          res.setHeader('x-response-time', `${Date.now() - start}ms`);
        },
        error: () => {
          const res = http.getResponse<Response>();
          res.setHeader('x-response-time', `${Date.now() - start}ms`);
        },
      }),
    );
  }
}
