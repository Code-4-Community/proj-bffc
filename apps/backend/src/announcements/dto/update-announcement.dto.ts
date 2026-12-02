import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export const ANNOUNCEMENT_MAX_LENGTH = 2000;

/**
 * Partial update. Omitted fields are left unchanged.
 * Uses ValidateIf instead of IsOptional so an explicit `null` is rejected
 * rather than silently skipped (IsOptional treats null as "not provided").
 */
export class UpdateAnnouncementDto {
  @ApiPropertyOptional({
    maxLength: ANNOUNCEMENT_MAX_LENGTH,
    example: 'Workday moved to Sunday at 10am.',
  })
  @ValidateIf((o) => o.content !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(ANNOUNCEMENT_MAX_LENGTH)
  content?: string;

  @ApiPropertyOptional({
    example: '2026-11-28',
    description: 'Announcement date (YYYY-MM-DD)',
  })
  @ValidateIf((o) => o.date !== undefined)
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  @IsISO8601({ strict: true }) // rejects impossible dates like 2026-02-30
  date?: string;
}
