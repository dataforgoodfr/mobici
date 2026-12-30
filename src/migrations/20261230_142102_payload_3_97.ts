import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "admins" ADD COLUMN "reset_password_requested_at" timestamp(3) with time zone;
  ALTER TABLE "media" ADD COLUMN "_objectkey" varchar;
  CREATE INDEX "organizations_locales_parent_id_idx" ON "organizations_locales" USING btree ("_parent_id");
  CREATE INDEX "interpellations_timeline_locales_parent_id_idx" ON "interpellations_timeline_locales" USING btree ("_parent_id");
  CREATE INDEX "interpellations_default_messages_locales_parent_id_idx" ON "interpellations_default_messages_locales" USING btree ("_parent_id");
  CREATE INDEX "interpellations_locales_parent_id_idx" ON "interpellations_locales" USING btree ("_parent_id");
  CREATE INDEX "petitions_tiers_locales_parent_id_idx" ON "petitions_tiers_locales" USING btree ("_parent_id");
  CREATE INDEX "petitions_additional_fields_locales_parent_id_idx" ON "petitions_additional_fields_locales" USING btree ("_parent_id");
  CREATE INDEX "petitions_locales_parent_id_idx" ON "petitions_locales" USING btree ("_parent_id");
  CREATE INDEX "campaign_targets_channels_feedback_fields_locales_parent_idx" ON "campaign_targets_channels_feedback_fields_locales" USING btree ("_parent_id");
  CREATE INDEX "campaign_targets_channels_locales_parent_id_idx" ON "campaign_targets_channels_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "organizations_locales_parent_id_idx";
  DROP INDEX "interpellations_timeline_locales_parent_id_idx";
  DROP INDEX "interpellations_default_messages_locales_parent_id_idx";
  DROP INDEX "interpellations_locales_parent_id_idx";
  DROP INDEX "petitions_tiers_locales_parent_id_idx";
  DROP INDEX "petitions_additional_fields_locales_parent_id_idx";
  DROP INDEX "petitions_locales_parent_id_idx";
  DROP INDEX "campaign_targets_channels_feedback_fields_locales_parent_idx";
  DROP INDEX "campaign_targets_channels_locales_parent_id_idx";
  ALTER TABLE "admins" DROP COLUMN "reset_password_requested_at";
  ALTER TABLE "media" DROP COLUMN "_objectkey";`)
}
