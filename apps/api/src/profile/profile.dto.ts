import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsIn(['en', 'hi', 'mr'])
  preferredLanguage?: 'en' | 'hi' | 'mr';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarUrl?: string;
}
