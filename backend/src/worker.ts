import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AppModule } from "./app.module";
import { OutboxService } from "./outbox/outbox.service";
import { SimulatorService } from "./simulator/simulator.service";
import { QueuesService } from "./queues/queues.service";
import { PinoLogger } from "./common/logger/pino-logger.service";

/**
 * Worker entry point: runs the outbox publisher, simulator heartbeat
 * and BullMQ queue consumers alongside the API's domain services.
 * Safe to run multiple replicas; distributed leases prevent duplicate work.
 */
async function bootstrapWorker(): Promise<void> {
  process.env.WORKER_MODE = "true";
  const logger = new Logger("Worker");
  const app = await NestFactory.createApplicationContext(AppModule, {
    bufferLogs: true,
  });
  const config = app.get(ConfigService);
  app.useLogger(new PinoLogger(config.get<string>("LOG_LEVEL") || "info"));

  logger.log("Worker started; outbox publisher active");
  void app.get(OutboxService);
  if (config.get<boolean>("SIMULATOR_ENABLED") !== false) {
    logger.log("Simulator active in worker");
    void app.get(SimulatorService);
  }
  void app.get(QueuesService);

  let shutdown: Promise<void> | null = null;
  const graceful = (signal: string) => {
    if (shutdown) return;
    shutdown = (async () => {
      logger.log(`Received ${signal}; shutting down worker`);
      await app.close();
      logger.log("Worker shutdown complete");
    })();
  };
  process.on("SIGTERM", () => void graceful("SIGTERM"));
  process.on("SIGINT", () => void graceful("SIGINT"));
}

void bootstrapWorker();
