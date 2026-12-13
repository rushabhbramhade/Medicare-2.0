import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export class AnalyzeDocumentDto {
  @IsBoolean()
  consent!: boolean;

  @IsOptional()
  @IsIn(['text', 'auto'])
  analysisMode?: 'text' | 'auto';
}
