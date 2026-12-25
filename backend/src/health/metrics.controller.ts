import { Controller, Get, Header } from '@nestjs/common';
import { registry } from '../observability/metrics';

@Controller('api/metrics')
export class MetricsController {
  @Header('Content-Type', registry.contentType)
  @Get()
  async scrape(): Promise<string> {
    return registry.metrics();
  }
}
