import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import {
  CompareMedicinesDto,
  ConfirmPrescriptionDto,
  CreateReminderDto,
  CreateUserMedicineDto,
  MedicineSearchDto,
  PharmacyQueryDto,
  ReminderStatusDto,
  UpdateReminderDto,
  UpdateUserMedicineDto,
} from './medicine.dto';
import { MedicineService } from './medicine.service';

@Controller('api/v1/medicine-intelligence')
@UseGuards(AuthGuard)
export class MedicineController {
  constructor(private readonly medicine: MedicineService) {}

  @Get('search')
  searchReal(@Query() query: MedicineSearchDto) {
    return this.medicine.search(query);
  }

  @Get('medicines')
  search(@Query() query: MedicineSearchDto) {
    return this.medicine.search(query);
  }

  @Get('sources/status')
  sourceStatus() {
    return this.medicine.sourceHealth();
  }

  @Get('prices/india')
  pricesIndia() {
    return this.medicine.priceReference();
  }

  @Get('medicines/:source/:recordId')
  getBySource(@Param('source') source: string, @Param('recordId') recordId: string) {
    return this.medicine.get(`${source}:${recordId}`);
  }

  @Get('medicines/:id')
  get(@Param('id') id: string) {
    return this.medicine.get(id);
  }

  @Post('compare')
  compare(@Body() dto: CompareMedicinesDto) {
    return this.medicine.compare(dto);
  }

  @Get('my-medicines')
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.medicine.listMyMedicines(user);
  }

  @Post('my-medicines')
  addMine(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateUserMedicineDto) {
    return this.medicine.addMyMedicine(user, dto);
  }

  @Patch('my-medicines/:id')
  updateMine(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserMedicineDto,
  ) {
    return this.medicine.updateMyMedicine(user, id, dto);
  }

  @Delete('my-medicines/:id')
  deleteMine(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.medicine.deleteMyMedicine(user, id);
  }

  @Get('prescriptions')
  listPrescriptions(@CurrentUser() user: AuthenticatedUser) {
    return this.medicine.listPrescriptions(user);
  }

  @Post('prescriptions')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  uploadPrescription(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.medicine.uploadPrescription(user, file);
  }

  @Get('prescriptions/:id')
  getPrescription(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.medicine.getPrescription(user, id);
  }

  @Post('prescriptions/:id/process')
  processPrescription(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.medicine.processPrescription(user, id);
  }

  @Get('prescriptions/:id/extractions')
  async extractions(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const prescription = await this.medicine.getPrescription(user, id);
    return {
      available: !!prescription.extraction,
      extraction: prescription.extraction,
      status: prescription.status,
      message: prescription.error,
    };
  }

  @Post('prescriptions/:id/confirm')
  confirm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ConfirmPrescriptionDto,
  ) {
    return this.medicine.confirmPrescription(user, id, dto);
  }

  @Delete('prescriptions/:id')
  deletePrescription(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.medicine.deletePrescription(user, id);
  }

  @Get('reminders')
  listReminders(@CurrentUser() user: AuthenticatedUser) {
    return this.medicine.listReminders(user);
  }

  @Post('reminders')
  createReminder(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateReminderDto) {
    return this.medicine.createReminder(user, dto);
  }

  @Patch('reminders/:id')
  updateReminder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateReminderDto,
  ) {
    return this.medicine.updateReminder(user, id, dto);
  }

  @Post('reminders/:id/status')
  markReminder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReminderStatusDto,
  ) {
    return this.medicine.markReminder(user, id, dto);
  }

  @Delete('reminders/:id')
  deleteReminder(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.medicine.deleteReminder(user, id);
  }

  @Get('prices/reference')
  prices() {
    return this.medicine.priceReference();
  }

  @Get('pharmacies')
  pharmacies(@Query() query: PharmacyQueryDto) {
    return this.medicine.pharmacies(query.lat, query.lng, query.city);
  }
}
