import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCognitoSubToUsers1795887426383 implements MigrationInterface {
  name = 'AddCognitoSubToUsers1795887426383';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "cognito_sub" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "UQ_1ac76d6d17ea198c621bdc4e292" UNIQUE ("cognito_sub")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "UQ_1ac76d6d17ea198c621bdc4e292"`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "cognito_sub"`);
  }
}
