import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "campaign_targets" ADD COLUMN "area" varchar;
  CREATE INDEX "campaign_targets_area_idx" ON "campaign_targets" USING btree ("area");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "campaign_targets_area_idx";
  ALTER TABLE "campaign_targets" DROP COLUMN "area";`)
}
