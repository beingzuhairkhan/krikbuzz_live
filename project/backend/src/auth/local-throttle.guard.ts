import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import Redis from 'ioredis';
import { Inject } from '@nestjs/common';
import { REDIS_PRIMARY } from '../redis/redis.module';
import { Request, Response } from 'express';

const SIGNUP_LIMIT = 10;
const SIGNUP_WINDOW = 60;
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW = 60;

@Injectable()
export class LocalThrottleGuard implements CanActivate {
  constructor(
    @Inject(REDIS_PRIMARY) private readonly redis: Redis,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const path = req.path || req.url;
    const isSignup = path.includes('signup');
    const limit = isSignup ? SIGNUP_LIMIT : LOGIN_LIMIT;
    const window = isSignup ? SIGNUP_WINDOW : LOGIN_WINDOW;

    const ip = req.ip || 'unknown';
    const key = `ratelimit:auth:${isSignup ? 'signup' : 'login'}:${ip}`;
    try {
      const [count, ttl] = (await this.redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return {n,redis.call('TTL',KEYS[1])}",
        1,
        key,
        String(window),
      )) as [number, number];
      if (count > limit) {
        res.setHeader('Retry-After', String(ttl > 0 ? ttl : window));
        throw new HttpException(
          'Too many attempts, try later',
          429,
        );
      }
      return true;
    } catch (e) {
      if (e instanceof HttpException) throw e;
      // Redis unavailable -> fail closed for auth brute force protection.
      throw new ServiceUnavailableException('Rate limiter unavailable');
    }
  }
}
