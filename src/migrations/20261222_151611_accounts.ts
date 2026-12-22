import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Renames instead of the drop-and-create Payload generates: accounts keep their
// ids, so signatures and submissions still point at the right person. Sessions
// are not carried over, since the old ones have no token to hash.

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "citizens_sessions";
  ALTER TABLE "citizens" RENAME TO "accounts";
  ALTER SEQUENCE "citizens_id_seq" RENAME TO "accounts_id_seq";
  ALTER TABLE "accounts" RENAME CONSTRAINT "citizens_pkey" TO "accounts_pkey";
  ALTER INDEX "citizens_email_idx" RENAME TO "accounts_email_idx";
  ALTER INDEX "citizens_updated_at_idx" RENAME TO "accounts_updated_at_idx";
  ALTER INDEX "citizens_created_at_idx" RENAME TO "accounts_created_at_idx";
  ALTER TABLE "accounts"
    DROP COLUMN "reset_password_token",
    DROP COLUMN "reset_password_expiration",
    DROP COLUMN "salt",
    DROP COLUMN "hash",
    DROP COLUMN "login_attempts",
    DROP COLUMN "lock_until";

  ALTER TABLE "interpellation_submissions" RENAME CONSTRAINT "interpellation_submissions_citizen_id_citizens_id_fk" TO "interpellation_submissions_citizen_id_accounts_id_fk";
  ALTER TABLE "petition_signatures" RENAME CONSTRAINT "petition_signatures_citizen_id_citizens_id_fk" TO "petition_signatures_citizen_id_accounts_id_fk";

  CREATE TYPE "public"."enum_account_sessions_method" AS ENUM('magic-link');
  CREATE TABLE "account_sessions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"account_id" integer NOT NULL,
  	"token_hash" varchar NOT NULL,
  	"method" "enum_account_sessions_method" NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "account_sessions" ADD CONSTRAINT "account_sessions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "account_sessions_account_idx" ON "account_sessions" USING btree ("account_id");
  CREATE UNIQUE INDEX "account_sessions_token_hash_idx" ON "account_sessions" USING btree ("token_hash");
  CREATE INDEX "account_sessions_updated_at_idx" ON "account_sessions" USING btree ("updated_at");
  CREATE INDEX "account_sessions_created_at_idx" ON "account_sessions" USING btree ("created_at");

  ALTER TABLE "payload_locked_documents_rels" RENAME COLUMN "citizens_id" TO "accounts_id";
  ALTER TABLE "payload_locked_documents_rels" RENAME CONSTRAINT "payload_locked_documents_rels_citizens_fk" TO "payload_locked_documents_rels_accounts_fk";
  ALTER INDEX "payload_locked_documents_rels_citizens_id_idx" RENAME TO "payload_locked_documents_rels_accounts_id_idx";
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "account_sessions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_account_sessions_fk" FOREIGN KEY ("account_sessions_id") REFERENCES "public"."account_sessions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_account_sessions_id_idx" ON "payload_locked_documents_rels" USING btree ("account_sessions_id");
  ALTER TABLE "payload_preferences_rels" DROP COLUMN "citizens_id";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_preferences_rels" ADD COLUMN "citizens_id" integer;
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "account_sessions_id";
  ALTER INDEX "payload_locked_documents_rels_accounts_id_idx" RENAME TO "payload_locked_documents_rels_citizens_id_idx";
  ALTER TABLE "payload_locked_documents_rels" RENAME CONSTRAINT "payload_locked_documents_rels_accounts_fk" TO "payload_locked_documents_rels_citizens_fk";
  ALTER TABLE "payload_locked_documents_rels" RENAME COLUMN "accounts_id" TO "citizens_id";

  DROP TABLE "account_sessions";
  DROP TYPE "public"."enum_account_sessions_method";

  ALTER TABLE "petition_signatures" RENAME CONSTRAINT "petition_signatures_citizen_id_accounts_id_fk" TO "petition_signatures_citizen_id_citizens_id_fk";
  ALTER TABLE "interpellation_submissions" RENAME CONSTRAINT "interpellation_submissions_citizen_id_accounts_id_fk" TO "interpellation_submissions_citizen_id_citizens_id_fk";

  ALTER TABLE "accounts"
    ADD COLUMN "reset_password_token" varchar,
    ADD COLUMN "reset_password_expiration" timestamp(3) with time zone,
    ADD COLUMN "salt" varchar,
    ADD COLUMN "hash" varchar,
    ADD COLUMN "login_attempts" numeric DEFAULT 0,
    ADD COLUMN "lock_until" timestamp(3) with time zone;
  ALTER INDEX "accounts_created_at_idx" RENAME TO "citizens_created_at_idx";
  ALTER INDEX "accounts_updated_at_idx" RENAME TO "citizens_updated_at_idx";
  ALTER INDEX "accounts_email_idx" RENAME TO "citizens_email_idx";
  ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_pkey" TO "citizens_pkey";
  ALTER SEQUENCE "accounts_id_seq" RENAME TO "citizens_id_seq";
  ALTER TABLE "accounts" RENAME TO "citizens";

  CREATE TABLE "citizens_sessions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"created_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  ALTER TABLE "citizens_sessions" ADD CONSTRAINT "citizens_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."citizens"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "citizens_sessions_order_idx" ON "citizens_sessions" USING btree ("_order");
  CREATE INDEX "citizens_sessions_parent_id_idx" ON "citizens_sessions" USING btree ("_parent_id");

  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_citizens_fk" FOREIGN KEY ("citizens_id") REFERENCES "public"."citizens"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_preferences_rels_citizens_id_idx" ON "payload_preferences_rels" USING btree ("citizens_id");`)
}
