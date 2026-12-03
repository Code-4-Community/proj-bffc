import { ApiProperty } from '@nestjs/swagger';

/**
 * Response for POST /announcement. Field names follow the ticket:
 * `body` is the stored `info` column, `createdAt` is the `date` column,
 * and `authorId` is `steward_id`.
 */
export class CreatedAnnouncementResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  siteId!: string;

  @ApiProperty({ example: 'Volunteer workday this Saturday at 10am.' })
  body!: string;

  @ApiProperty({
    example: '2026-11-28',
    description:
      'Date the announcement was published (YYYY-MM-DD, Boston time)',
  })
  createdAt!: string;

  @ApiProperty({ format: 'uuid', description: 'User ID of the author' })
  authorId!: string;
}
