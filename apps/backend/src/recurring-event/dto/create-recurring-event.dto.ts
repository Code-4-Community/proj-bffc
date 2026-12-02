import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow } from 'class-validator';

import { RecurrenceFrequency } from '../../entities/recurring-event.entity';

/**
 * Request body for `POST /recurringEvent`.
 *
 * The recurrence rule is `frequency` + `endDate`, matching the current
 * `recurring_events` columns. Interval, days of week and occurrence count are
 * not stored yet.
 *
 * TODO(validation stage): replace `@Allow()` with real validators. `@Allow()`
 * only keeps each field from being stripped by the global
 * `ValidationPipe({ whitelist: true })`; it does not validate anything.
 */
export class CreateRecurringEventDto {
  @ApiProperty({ format: 'uuid', description: 'Site the event belongs to' })
  @Allow()
  site_id!: string;

  @ApiProperty({ description: 'Event title' })
  @Allow()
  name!: string;

  @ApiProperty()
  @Allow()
  description!: string;

  @ApiProperty({ description: 'Where the event happens' })
  @Allow()
  place!: string;

  @ApiProperty({
    description: 'Date of the first occurrence (YYYY-MM-DD)',
    example: '2026-12-05',
  })
  @Allow()
  startDate!: string;

  @ApiProperty({
    description: 'Start time of each occurrence (HH:MM or HH:MM:SS)',
    example: '09:00:00',
  })
  @Allow()
  startTime!: string;

  @ApiProperty({
    description: 'End time of each occurrence (HH:MM or HH:MM:SS)',
    example: '12:00:00',
  })
  @Allow()
  endTime!: string;

  @ApiProperty({
    description: 'How often the event repeats',
    enum: RecurrenceFrequency,
    example: RecurrenceFrequency.WEEKLY,
  })
  @Allow()
  frequency!: RecurrenceFrequency;

  @ApiProperty({
    description: 'Last date the series can occur on (YYYY-MM-DD)',
    example: '2027-05-29',
  })
  @Allow()
  endDate!: string;

  @ApiPropertyOptional({ description: 'S3 key of the event flyer' })
  @Allow()
  flyerS3Key?: string;
}
