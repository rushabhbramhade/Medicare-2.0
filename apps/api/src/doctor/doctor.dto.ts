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
  Max,
  MaxLength,
  Min,
  Matches,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class DoctorSearchDto {
  @IsOptional() @IsString() @MaxLength(160) q?: string;
  @IsOptional() @IsString() @MaxLength(120) specialty?: string;
  @IsOptional() @IsString() @MaxLength(120) city?: string;
  @IsOptional() @IsString() @MaxLength(120) language?: string;
  @IsOptional() @IsString() @MaxLength(120) systemOfMedicine?: string;
  @IsOptional() @IsIn(['in_person', 'video']) consultationType?: 'in_person' | 'video';
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class DoctorPlacesDto {
  @IsOptional() @IsString() @MaxLength(160) q?: string;
  @IsOptional() @IsString() @MaxLength(120) city?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20) limit?: number;
}

export class RecommendSpecialtyDto {
  @IsString() @MinLength(2) @MaxLength(1000) concern!: string;
  @IsOptional() @IsIn(['en', 'hi', 'mr']) language?: 'en' | 'hi' | 'mr';
}

export class CreateAppointmentDto {
  @IsString() @MinLength(1) doctorId!: string;
  @IsString() @MinLength(1) clinicId!: string;
  @IsString() @MinLength(1) availabilityId!: string;
  @IsIn(['in_person', 'video']) consultationType!: 'in_person' | 'video';
  @IsOptional() @IsString() @MaxLength(500) patientNote?: string;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}

export class AppointmentDecisionDto {
  @IsIn(['confirmed', 'declined']) decision!: 'confirmed' | 'declined';
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class CancelAppointmentDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class QualificationDto {
  @IsString() @MinLength(1) @MaxLength(120) qualification!: string;
  @IsString() @MinLength(1) @MaxLength(160) institution!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1950) @Max(2100) year?: number;
}

export class ClinicInputDto {
  @IsOptional() @IsString() @MaxLength(120) id?: string;
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @IsString() @MinLength(3) @MaxLength(300) address!: string;
  @IsString() @MinLength(2) @MaxLength(100) city!: string;
  @IsOptional() @IsString() @MaxLength(100) state?: string;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude!: number;
  @IsOptional() @IsString() @MaxLength(30) publicPhone?: string;
  @IsOptional() @IsString() @MaxLength(300) website?: string;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
}

export class DoctorProfileDto {
  @IsString() @MinLength(2) @MaxLength(160) fullName!: string;
  @IsString() @MinLength(1) primarySpecialtyId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @IsString({ each: true }) specialties!: string[];
  @Type(() => Number) @IsInt() @Min(0) @Max(70) experienceYears!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => QualificationDto)
  qualifications!: QualificationDto[];
  @IsString() @MinLength(20) @MaxLength(2000) bio!: string;
  @Type(() => Number) @IsNumber() @Min(0) @Max(100000) consultationFee!: number;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) clinicIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => ClinicInputDto)
  clinics?: ClinicInputDto[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) languages!: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @IsIn(['in_person', 'video'], { each: true })
  consultationTypes!: Array<'in_person' | 'video'>;
  @IsOptional() @IsString() @MaxLength(30) publicPhone?: string;
  @IsOptional() @IsString() @MaxLength(160) publicEmail?: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(80) registrationNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) registrationBody?: string;
  @IsOptional() @IsString() @MaxLength(80) nmrId?: string;
  @IsOptional() @IsString() @MaxLength(80) hprId?: string;
  @IsOptional() @IsString() @MaxLength(80) systemOfMedicine?: string;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
  @IsOptional() @IsBoolean() consentToVerify?: boolean;
}

export class VerifyDoctorDto {
  @IsIn(['verified', 'unverified', 'rejected', 'pending'])
  status!: 'verified' | 'unverified' | 'rejected' | 'pending';
  @IsOptional() @IsIn(['nmr_manual', 'hpr', 'other']) method?: 'nmr_manual' | 'hpr' | 'other';
  @IsOptional() @IsString() @MaxLength(160) sourceName?: string;
  @IsOptional() @IsString() @MaxLength(300) sourceReference?: string;
  @IsOptional() @IsDateString() checkedAt?: string;
  @IsOptional() @IsDateString() nextReviewAt?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsBoolean() publish?: boolean;
}

export class DoctorStatusDto {
  @IsIn(['published', 'pending_verification', 'suspended', 'archived'])
  profileStatus!: 'published' | 'pending_verification' | 'suspended' | 'archived';
}

export class AddAvailabilityDto {
  @IsString() @MinLength(1) clinicId!: string;
  @IsDateString() startAt!: string;
  @IsDateString() endAt!: string;
  @IsIn(['in_person', 'video']) consultationType!: 'in_person' | 'video';
}


export class ScheduleRuleDto {
  @IsString() @MinLength(1) clinicId!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(6) weekday!: number;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime!: string;
  @Type(() => Number) @IsInt() @Min(10) @Max(120) slotMinutes!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @IsIn(['in_person', 'video'], { each: true })
  consultationTypes!: Array<'in_person' | 'video'>;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
  @IsOptional() @IsDateString() effectiveFrom?: string;
  @IsOptional() @IsDateString() effectiveTo?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class UpdateScheduleRuleDto {
  @IsOptional() @IsString() @MinLength(1) clinicId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(6) weekday?: number;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime?: string;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(10) @Max(120) slotMinutes?: number;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @IsIn(['in_person', 'video'], { each: true })
  consultationTypes?: Array<'in_person' | 'video'>;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
  @IsOptional() @IsDateString() effectiveFrom?: string;
  @IsOptional() @IsDateString() effectiveTo?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class ScheduleExceptionDto {
  @IsString() @MinLength(1) clinicId!: string;
  @IsDateString() date!: string;
  @IsIn(['closed', 'custom']) type!: 'closed' | 'custom';
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime?: string;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime?: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
