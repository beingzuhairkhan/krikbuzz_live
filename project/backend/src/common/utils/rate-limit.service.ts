import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { REDIS_PRIMARY } from '../../redis/redis.module';
import { tooMany, unavailable, ApiException } from '../errors/api.errors';

@Injectable()
export class RateLimitService {
  constructor(
    @Inject(REDIS_PRIMARY) private readonly redis: Redis,
    private readonly config: ConfigService,
  ) {}

  /** Atomic Redis counter and expiry, shared across every API replica. */
  private async consume(
    key: string,
    limit: number,
    window: number,
    message: string,
  ): Promise<void> {
    try {
      const [count, ttl] = (await this.redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return {n,redis.call('TTL',KEYS[1])}",
        1,
        key,
        String(window),
      )) as [number, number];
      if (count > limit) {
        throw tooMany(message, ttl > 0 ? ttl : window);
      }
    } catch (err) {
      if (err instanceof ApiException) throw err;
      throw unavailable('Rate limiter unavailable');
    }
  }

  async consumeChat(userKey: string, matchId: string): Promise<void> {
    const limit = this.config.get<number>('CHAT_RATE_LIMIT') as number;
    const window = this.config.get<number>('CHAT_RATE_WINDOW_SECONDS') as number;
    await this.consume(
      `ratelimit:chat:${matchId}:${userKey}`,
      limit,
      window,
      `Max ${limit} messages per ${window} seconds`,
    );
  }

  async consumeAsk(userKey: string): Promise<void> {
    const limit = this.config.get<number>('ASK_RATE_LIMIT') as number;
    const window = this.config.get<number>('ASK_RATE_WINDOW_SECONDS') as number;
    await this.consume(
      `ratelimit:ask:${userKey}`,
      limit,
      window,
      'Too many AI requests',
    );
  }
}
