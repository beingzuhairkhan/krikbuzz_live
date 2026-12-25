import {
  Global,
  Module,
  Provider,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Inject,
} from '@nestjs/common';
import Redis from 'ioredis';
import { ConfigService } from '@nestjs/config';

export const REDIS_PRIMARY = 'REDIS_PRIMARY';
export const REDIS_SUBSCRIBER = 'REDIS_SUBSCRIBER';

export function redisVersionWarning(info: string): string | undefined {
  const version = /^redis_version:([^\r\n]+)/m.exec(info)?.[1];
  if (!version) {
    return 'Redis >=6.2 required; unable to determine Redis server version';
  }
  const [major, minor] = version.split('.').map(Number);
  if (!Number.isInteger(major) || !Number.isInteger(minor)) {
    return `Redis >=6.2 required; unrecognized Redis version ${version}`;
  }
  if (major < 6 || (major === 6 && minor < 2)) {
    return `Redis >=6.2 required; detected Redis ${version}`;
  }
  return undefined;
}

const primaryProvider: Provider = {
  provide: REDIS_PRIMARY,
  useFactory: (cfg: ConfigService): Redis => {
    const client = new Redis(cfg.get<string>('REDIS_URL') as string, {
      maxRetriesPerRequest: 2,
      retryStrategy: (t: number) => Math.min(t * 200, 5000),
      lazyConnect: false,
    });
    client.setMaxListeners(0);
    return client;
  },
  inject: [ConfigService],
};

const subscriberProvider: Provider = {
  provide: REDIS_SUBSCRIBER,
  useFactory: (cfg: ConfigService): Redis => {
    const client = new Redis(cfg.get<string>('REDIS_URL') as string, {
      maxRetriesPerRequest: 2,
      retryStrategy: (t: number) => Math.min(t * 200, 5000),
      lazyConnect: false,
    });
    client.setMaxListeners(0);
    return client;
  },
  inject: [ConfigService],
};

@Global()
@Module({
  providers: [primaryProvider, subscriberProvider],
  exports: [REDIS_PRIMARY, REDIS_SUBSCRIBER],
})
export class RedisModule implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisModule.name);

  constructor(
    @Inject(REDIS_PRIMARY) private readonly primary: Redis,
    @Inject(REDIS_SUBSCRIBER) private readonly subscriber: Redis,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      const warning = redisVersionWarning(await this.primary.info('server'));
      if (warning) this.logger.warn(warning);
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown error';
      this.logger.warn(`Redis >=6.2 required; version check failed (${name})`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([
      this.primary.quit(),
      this.subscriber.quit(),
    ]);
  }
}
