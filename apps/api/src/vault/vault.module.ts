import { Module } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { VaultController } from './vault.controller';
import { VaultService } from './vault.service';

@Module({
  controllers: [VaultController],
  providers: [VaultService, AuthGuard],
})
export class VaultModule {}
