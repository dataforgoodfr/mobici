import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_account_sessions_method" ADD VALUE 'oidc';
  ALTER TABLE "accounts" ADD COLUMN "oidc_issuer" varchar;
  ALTER TABLE "accounts" ADD COLUMN "oidc_subject" varchar;
  ALTER TABLE "account_sessions" ADD COLUMN "oidc_sid" varchar;
  ALTER TABLE "account_sessions" ADD COLUMN "id_token" varchar;
  ALTER TABLE "account_sessions" ADD COLUMN "refresh_token" varchar;
  ALTER TABLE "account_sessions" ADD COLUMN "access_token_expires_at" timestamp(3) with time zone;
  CREATE UNIQUE INDEX "oidcIssuer_oidcSubject_idx" ON "accounts" USING btree ("oidc_issuer","oidc_subject");
  CREATE INDEX "account_sessions_oidc_sid_idx" ON "account_sessions" USING btree ("oidc_sid");`)
}

// OIDC sessions are deleted: 'oidc' is no longer a valid method. Those people sign in again.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "account_sessions" WHERE "method" = 'oidc';
  ALTER TABLE "account_sessions" ALTER COLUMN "method" SET DATA TYPE text;
  DROP TYPE "public"."enum_account_sessions_method";
  CREATE TYPE "public"."enum_account_sessions_method" AS ENUM('magic-link');
  ALTER TABLE "account_sessions" ALTER COLUMN "method" SET DATA TYPE "public"."enum_account_sessions_method" USING "method"::"public"."enum_account_sessions_method";
  DROP INDEX "oidcIssuer_oidcSubject_idx";
  DROP INDEX "account_sessions_oidc_sid_idx";
  ALTER TABLE "accounts" DROP COLUMN "oidc_issuer";
  ALTER TABLE "accounts" DROP COLUMN "oidc_subject";
  ALTER TABLE "account_sessions" DROP COLUMN "oidc_sid";
  ALTER TABLE "account_sessions" DROP COLUMN "id_token";
  ALTER TABLE "account_sessions" DROP COLUMN "refresh_token";
  ALTER TABLE "account_sessions" DROP COLUMN "access_token_expires_at";`)
}
