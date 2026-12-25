import { redisVersionWarning } from '../../src/redis/redis.module';

describe('Redis version compatibility warning', () => {
  it('warns for versions below 6.2 and accepts supported versions', () => {
    expect(redisVersionWarning('redis_version:5.0.14.1')).toBe(
      'Redis >=6.2 required; detected Redis 5.0.14.1',
    );
    expect(redisVersionWarning('redis_version:6.1.9')).toContain(
      'Redis >=6.2 required',
    );
    expect(redisVersionWarning('redis_version:7.0.0')).toBeUndefined();
  });

  it('returns a warning instead of throwing when the version is unavailable', () => {
    expect(redisVersionWarning('')).toContain('Redis >=6.2 required');
  });
});
