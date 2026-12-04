import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { RecurrenceFrequency } from '../../entities/recurring-event.entity';

export class RecurringEventSiteDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

/**
 * Recurring event returned by `GET /recurringEvent/{site_id}`.
 */
export class RecurringEventResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: RecurringEventSiteDto })
  site!: RecurringEventSiteDto;

  @ApiProperty({ description: 'Event name/title' })
  name!: string;

  @ApiProperty({
    description: 'Event date (YYYY-MM-DD)',
    example: '2026-10-25',
  })
  date!: string;

  @ApiProperty({
    description: 'Event start time (HH:MM:SS)',
    example: '14:00:00',
  })
  time!: string;

  @ApiProperty({ description: 'Event description' })
  description!: string;

  @ApiProperty({ description: 'Meeting location or place' })
  place!: string;
}

/**
 * Recurring event returned by `POST /recurringEvent`: the list fields plus the
 * end time, flyer and recurrence rule.
 */
export class RecurringEventDetailDto extends RecurringEventResponseDto {
  @ApiPropertyOptional({
    description: 'Event end time (HH:MM:SS)',
    example: '12:00:00',
  })
  endTime?: string;

  @ApiProperty({
    description: 'How often the event repeats',
    enum: RecurrenceFrequency,
  })
  frequency!: RecurrenceFrequency;

  @ApiPropertyOptional({
    description: 'Last date the series can occur on (YYYY-MM-DD)',
    example: '2027-05-29',
  })
  endDate?: string;

  @ApiPropertyOptional({ description: 'S3 key of the event flyer' })
  flyerS3Key?: string;
}

/**
 * Paginated response for recurring events.
 */
export class PaginatedRecurringEventsDto {
  @ApiProperty({ type: [RecurringEventResponseDto] })
  data!: RecurringEventResponseDto[];

  @ApiProperty({ description: 'Total number of events' })
  total!: number;

  @ApiProperty({ description: 'Current page number' })
  page!: number;

  @ApiProperty({ description: 'Number of items per page' })
  limit!: number;
}
