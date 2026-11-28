import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the schema changes from a58fb4b (event-exception rescheduling):
 * - new nullable `newDate` column
 * - `newStartTime` changed from timestamptz to time, preserving existing values
 * - `event_id` made NOT NULL
 */
export class UpdateEventExceptionReschedule1795901752145
  implements MigrationInterface
{
  name = 'UpdateEventExceptionReschedule1795901752145';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "event_exceptions" ADD "newDate" date`,
    );

    // Split existing reschedule timestamps into a date and a time (Boston time)
    await queryRunner.query(
      `UPDATE "event_exceptions"
       SET "newDate" = ("newStartTime" AT TIME ZONE 'America/New_York')::date
       WHERE "newStartTime" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "event_exceptions"
       ALTER COLUMN "newStartTime" TYPE TIME
       USING ("newStartTime" AT TIME ZONE 'America/New_York')::time`,
    );

    await queryRunner.query(
      `ALTER TABLE "event_exceptions" ALTER COLUMN "event_id" SET NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "event_exceptions" ALTER COLUMN "event_id" DROP NOT NULL`,
    );

    // Recombine the date and time into a single timestamp
    await queryRunner.query(
      `ALTER TABLE "event_exceptions"
       ALTER COLUMN "newStartTime" TYPE TIMESTAMP WITH TIME ZONE
       USING (("newDate" + "newStartTime") AT TIME ZONE 'America/New_York')`,
    );

    await queryRunner.query(
      `ALTER TABLE "event_exceptions" DROP COLUMN "newDate"`,
    );
  }
}
