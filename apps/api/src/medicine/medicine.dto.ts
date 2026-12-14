import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class MedicineSearchDto {
  @IsOptional() @IsString() @MaxLength(160) q?: string;
  @IsOptional() @IsString() @MaxLength(120) ingredient?: string;
  @IsOptional() @IsString() @MaxLength(80) form?: string;
  @IsOptional() @IsString() @MaxLength(80) strength?: string;
  @IsOptional() @IsIn(['IN', 'US']) region?: 'IN' | 'US';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class CompareMedicinesDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  ids!: string[];
}

export class CreateUserMedicineDto {
  @IsOptional() @IsString() @MaxLength(4096) medicineId?: string;
  @IsString() @MinLength(1) @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(160) genericName?: string;
  @IsOptional() @IsString() @MaxLength(80) strength?: string;
  @IsOptional() @IsString() @MaxLength(80) form?: string;
  @IsOptional() @IsString() @MaxLength(500) instructions?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class UpdateUserMedicineDto {
  @IsOptional() @IsString() @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(160) genericName?: string;
  @IsOptional() @IsString() @MaxLength(80) strength?: string;
  @IsOptional() @IsString() @MaxLength(80) form?: string;
  @IsOptional() @IsString() @MaxLength(500) instructions?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsIn(['active', 'completed', 'archived']) status?: 'active' | 'completed' | 'archived';
}

export class ConfirmedMedicineDto {
  @IsOptional() @IsString() @MaxLength(4096) medicineId?: string;
  @IsString() @MinLength(1) @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(160) genericName?: string;
  @IsOptional() @IsString() @MaxLength(80) strength?: string;
  @IsOptional() @IsString() @MaxLength(80) form?: string;
  @IsOptional() @IsString() @MaxLength(500) instructions?: string;
  @IsBoolean() reviewed!: boolean;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
}

export class ConfirmPrescriptionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ConfirmedMedicineDto)
  medicines!: ConfirmedMedicineDto[];
}

export class CreateReminderDto {
  @IsString() @MinLength(1) userMedicineId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { each: true })
  times!: string[];
  @IsIn(['daily', 'weekly', 'custom']) frequency!: 'daily' | 'weekly' | 'custom';
  @IsDateString() startDate!: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class UpdateReminderDto {
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6)
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { each: true }) times?: string[];
  @IsOptional() @IsIn(['daily', 'weekly', 'custom']) frequency?: 'daily' | 'weekly' | 'custom';
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class ReminderStatusDto {
  @IsIn(['taken', 'skipped', 'missed'])
  status!: 'taken' | 'skipped' | 'missed';
  @IsOptional() @IsString() @MaxLength(80) scheduledTime?: string;
}

export class PharmacyQueryDto {
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @IsString() @MaxLength(120) city?: string;
}
