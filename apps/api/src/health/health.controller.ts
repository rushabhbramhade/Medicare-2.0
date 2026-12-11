import { Controller, Get } from '@nestjs/common';
import { HealthService } from './health.service';

@Controller()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('health')
  liveness() {
    return this.health.liveness();
  }

  @Get('api/v1/health/readiness')
  readiness() {
    return this.health.readiness();
  }
}
