import { Type, Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

function normalizePhone(value: unknown): string {
  const raw = typeof value === 'string' ? value : '';
  const compact = raw.replace(/[^\d+]/g, '');
  if (!compact) return '';
  if (compact.startsWith('+')) return compact;
  if (compact.length === 10) return `+91${compact}`;
  if (compact.length === 12 && compact.startsWith('91')) return `+${compact}`;
  return compact;
}

const PHONE = /^\+?[1-9]\d{6,15}$/;

export class EmergencyProfileDto {
  @IsString()
  @MaxLength(120)
  helperName!: string;

  @Transform(({ value }) => normalizePhone(value))
  @Matches(PHONE, { message: 'Enter a valid helper phone number, for example +919876543210.' })
  helperPhone!: string;

  @IsOptional()
  @Transform(({ value }) => normalizePhone(value))
  @Matches(PHONE, { message: 'Enter a valid WhatsApp number or leave it blank.' })
  helperWhatsApp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  relationship?: string;

  @IsOptional()
  @Transform(({ value }) => normalizePhone(value))
  @Matches(PHONE, { message: 'Enter a valid patient phone number or leave it blank.' })
  patientPhone?: string;

  @IsBoolean()
  consentConfirmed!: boolean;
}

export class EmergencyLocationDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  accuracyMeters?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  capturedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;
}

export class CreateEmergencyEventDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => EmergencyLocationDto)
  location?: EmergencyLocationDto;
}

export class CancelEmergencyEventDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class RegisterDeviceDto {
  @IsIn(['web', 'android', 'ios'])
  platform!: 'web' | 'android' | 'ios';

  @IsString()
  @MaxLength(4096)
  registrationId!: string;

  @IsBoolean()
  notificationsEnabled!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  deviceLabel?: string;
}

export class AmbulanceDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @IsString()
  @MaxLength(30)
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  displayPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsString()
  @MaxLength(80)
  city!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  serviceAreas?: string[];

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @IsIn(['VERIFIED', 'UNVERIFIED', 'STALE', 'DISABLED'])
  verificationStatus?: 'VERIFIED' | 'UNVERIFIED' | 'STALE' | 'DISABLED';

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceUrl?: string;
}

export class UpdateAmbulanceDto {
  @IsOptional() @IsString() @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MaxLength(30) displayPhone?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) serviceAreas?: string[];
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @IsOptional() @IsIn(['VERIFIED', 'UNVERIFIED', 'STALE', 'DISABLED']) verificationStatus?: 'VERIFIED' | 'UNVERIFIED' | 'STALE' | 'DISABLED';
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsString() @MaxLength(500) sourceUrl?: string;
}

export class VerifyAmbulanceDto {
  @IsIn(['VERIFIED', 'UNVERIFIED', 'STALE', 'DISABLED'])
  verificationStatus!: 'VERIFIED' | 'UNVERIFIED' | 'STALE' | 'DISABLED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
