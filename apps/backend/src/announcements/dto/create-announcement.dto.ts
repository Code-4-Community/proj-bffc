import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export const ANNOUNCEMENT_MAX_LENGTH = 2000;

export class CreateAnnouncementDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Site to post the announcement to',
  })
  @IsUUID()
  siteId!: string;

  @ApiProperty({
    maxLength: ANNOUNCEMENT_MAX_LENGTH,
    example: 'Volunteer workday this Saturday at 10am. Bring gloves!',
  })
  // Trim first so whitespace-only body fails @IsNotEmpty
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(ANNOUNCEMENT_MAX_LENGTH)
  body!: string;
}
