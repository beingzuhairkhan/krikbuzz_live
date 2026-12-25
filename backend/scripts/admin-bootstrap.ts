import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  await app.close();
}

void bootstrap().catch((error: unknown) => {
  // Do not print configuration values or credentials.
  // eslint-disable-next-line no-console
  console.error('Admin bootstrap command failed:', error instanceof Error ? error.name : 'unknown error');
  process.exitCode = 1;
});
