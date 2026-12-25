import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RealtimeService } from '../../src/realtime/realtime.service';

export async function createRealTestApp(): Promise<INestApplication> {
  const mongoUri = process.env.TEST_MONGODB_URI;
  const redisUrl = process.env.TEST_REDIS_URL;
  if (!mongoUri || !redisUrl) {
    throw new Error(
      'Set TEST_MONGODB_URI (replica set) and TEST_REDIS_URL for integration/e2e tests',
    );
  }

  process.env.NODE_ENV = 'test';
  process.env.PORT = '3000';
  process.env.MONGODB_URI = mongoUri;
  process.env.MONGODB_DB = `krikbuzz_test_${process.pid}_${Date.now()}`;
  process.env.REDIS_URL = redisUrl;
  process.env.JWT_SECRET = 'test-only-secret-key-at-least-thirty-two-characters';
  process.env.SIMULATOR_ENABLED = 'false';
  process.env.WORKER_MODE = 'false';
  process.env.GROQ_API_KEY = '';
  process.env.GEMINI_API_KEY = '';

  const { AppModule } = await import('../../src/app.module');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  app.get(RealtimeService).attach(app.getHttpServer());
  await app.listen(0, '127.0.0.1');
  return app;
}

export async function closeRealTestApp(app: INestApplication): Promise<void> {
  await app.close();
}
