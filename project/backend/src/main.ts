import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { RealtimeService } from './realtime/realtime.service';
import { SimulatorService } from './simulator/simulator.service';
import { PinoLogger } from './common/logger/pino-logger.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  const config = app.get(ConfigService);
  app.useLogger(new PinoLogger(config.get<string>('LOG_LEVEL') || 'info'));

  app.use(helmet());
  app.useBodyParser('json', { limit: '64kb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const corsOrigins = (config.get<string>('CORS_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    credentials: true,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Krikbuzz Live API')
    .setDescription('Real-time cricket match centre backend')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  // Attach native WebSocket hub to the same HTTP server.
  const httpServer = app.getHttpServer();
  app.get(RealtimeService).attach(httpServer);

  await app.listen(config.get<number>('PORT') as number, '0.0.0.0');
  new Logger('Bootstrap').log(`API listening on port ${config.get<number>('PORT')}`);
  new Logger('Bootstrap').log('Simulator enabled=' + String(config.get<boolean>('SIMULATOR_ENABLED')));
  void app.get(SimulatorService); // trigger onModuleInit side effects eagerly
}

void bootstrap();
