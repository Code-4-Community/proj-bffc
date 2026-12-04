import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

import { RecurrenceFrequency } from '../../entities/recurring-event.entity';
import {
  DATE_PATTERN,
  IsAfterStartTime,
  TIME_PATTERN,
} from '../../events/dto/create-admin-event.dto';

// All sites are in Boston, so "today" is Boston's date regardless of the
// server's time zone. America/New_York handles the EST/EDT switch.
const BOSTON_TIME_ZONE = 'America/New_York';

const bostonDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: BOSTON_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Today in Boston as YYYY-MM-DD, so it compares correctly as a string
function today(): string {
  const parts = Object.fromEntries(
    bostonDateFormat
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** The decorated date (YYYY-MM-DD) must be today or later. */
function IsNotPastDate(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isNotPastDate',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must not be in the past`,
        ...options,
      },
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
            // Format errors are reported by @Matches instead.
            return true;
          }
          return value >= today();
        },
      },
    });
}

/** The decorated date must be on or after the sibling `startDate`. */
function IsOnOrAfterStartDate(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isOnOrAfterStartDate',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be on or after startDate`,
        ...options,
      },
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const start = (args.object as { startDate?: unknown }).startDate;
          if (
            typeof value !== 'string' ||
            typeof start !== 'string' ||
            !DATE_PATTERN.test(value) ||
            !DATE_PATTERN.test(start)
          ) {
            // Format errors are reported by @Matches instead.
            return true;
          }
          return value >= start;
        },
      },
    });
}

/**
 * Request body for `POST /recurringEvent`.
 *
 * The recurrence rule is `frequency` + `endDate`, matching the current
 * `recurring_events` columns. Interval, days of week and occurrence count are
 * not stored yet.
 */
export class CreateRecurringEventDto {
  @ApiProperty({ format: 'uuid', description: 'Site the event belongs to' })
  @IsUUID('all', { message: 'site_id must be a UUID' })
  site_id!: string;

  @ApiProperty({ description: 'Event title' })
  @IsString({ message: 'name must be a string' })
  @IsNotEmpty({ message: 'name should not be empty' })
  name!: string;

  @ApiProperty()
  @IsString({ message: 'description must be a string' })
  @IsNotEmpty({ message: 'description should not be empty' })
  description!: string;

  @ApiProperty({ description: 'Where the event happens' })
  @IsString({ message: 'place must be a string' })
  @IsNotEmpty({ message: 'place should not be empty' })
  place!: string;

  @ApiProperty({
    description: 'Date of the first occurrence (YYYY-MM-DD)',
    example: '2026-12-05',
  })
  @Matches(DATE_PATTERN, {
    message: 'startDate must be in YYYY-MM-DD format',
  })
  startDate!: string;

  @ApiProperty({
    description: 'Start time of each occurrence (HH:MM or HH:MM:SS)',
    example: '09:00:00',
  })
  @Matches(TIME_PATTERN, {
    message: 'startTime must be in HH:MM or HH:MM:SS format',
  })
  startTime!: string;

  @ApiProperty({
    description:
      'End time of each occurrence (HH:MM or HH:MM:SS), after startTime',
    example: '12:00:00',
  })
  @Matches(TIME_PATTERN, {
    message: 'endTime must be in HH:MM or HH:MM:SS format',
  })
  @IsAfterStartTime()
  endTime!: string;

  @ApiProperty({
    description: 'How often the event repeats',
    enum: RecurrenceFrequency,
    example: RecurrenceFrequency.WEEKLY,
  })
  @IsEnum(RecurrenceFrequency, {
    message: `frequency must be one of: ${Object.values(
      RecurrenceFrequency,
    ).join(', ')}`,
  })
  frequency!: RecurrenceFrequency;

  @ApiProperty({
    description:
      'Last date the series can occur on (YYYY-MM-DD). Not in the past, and on or after startDate.',
    example: '2027-05-29',
  })
  @Matches(DATE_PATTERN, {
    message: 'endDate must be in YYYY-MM-DD format',
  })
  @IsNotPastDate()
  @IsOnOrAfterStartDate()
  endDate!: string;

  @ApiPropertyOptional({ description: 'S3 key of the event flyer' })
  @IsOptional()
  @IsString({ message: 'flyerS3Key must be a string' })
  flyerS3Key?: string;
}
