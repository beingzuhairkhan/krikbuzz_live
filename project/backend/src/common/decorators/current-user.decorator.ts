import { JwtPayload } from '../../auth/jwt-payload.interface';
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

declare module 'express' {
  interface Request {
    user?: JwtPayload;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const req = ctx.switchToHttp().getRequest();
    return req.user as JwtPayload;
  },
);
