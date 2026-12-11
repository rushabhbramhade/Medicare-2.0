import { Module } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { IcareController } from './icare.controller';
import { IcareService } from './icare.service';

@Module({
  controllers: [IcareController],
  providers: [IcareService, AuthGuard],
})
export class IcareModule {}
