import { Global, Module } from '@nestjs/common';
import { AdminGuard } from './admin.guard';
import { AuditService } from './audit.service';
import { EmailService } from './email.service';
import { GoogleMapsService } from './google-maps.service';
import { JsonStoreService } from './json-store.service';
import { RolesService } from './roles.service';

@Global()
@Module({
  providers: [JsonStoreService, RolesService, AdminGuard, AuditService, GoogleMapsService, EmailService],
  exports: [JsonStoreService, RolesService, AdminGuard, AuditService, GoogleMapsService, EmailService],
})
export class CommonModule {}
