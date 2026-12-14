import { Module } from '@nestjs/common';
import { MedicineController } from './medicine.controller';
import { MedicineService } from './medicine.service';
import { MedicineSourceRegistry } from './sources/source-registry.service';

@Module({
  controllers: [MedicineController],
  providers: [MedicineService, MedicineSourceRegistry],
})
export class MedicineModule {}
