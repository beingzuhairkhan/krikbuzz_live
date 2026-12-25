import { LoggerService } from '@nestjs/common';
import pino, { Logger as Pino } from 'pino';
import { requestContext } from '../interceptors/request-id.middleware';

export class PinoLogger implements LoggerService {
  private readonly root: Pino;

  constructor(level = 'info') {
    this.root = pino({ level, base: { requestId: 'system' } });
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    const context = typeof optionalParams[0] === 'string' ? optionalParams[0] : undefined;
    this.active().info({ context }, String(message));
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    const trace = typeof optionalParams[0] === 'string' ? optionalParams[0] : undefined;
    const context = typeof optionalParams[1] === 'string' ? optionalParams[1] : undefined;
    this.active().error({ context, stack: trace }, String(message));
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    const context = typeof optionalParams[0] === 'string' ? optionalParams[0] : undefined;
    this.active().warn({ context }, String(message));
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    const context = typeof optionalParams[0] === 'string' ? optionalParams[0] : undefined;
    this.active().debug({ context }, String(message));
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    const context = typeof optionalParams[0] === 'string' ? optionalParams[0] : undefined;
    this.active().trace({ context }, String(message));
  }

  private active(): Pino {
    const requestId = requestContext.getStore()?.requestId;
    return requestId ? this.root.child({ requestId }) : this.root;
  }
}
