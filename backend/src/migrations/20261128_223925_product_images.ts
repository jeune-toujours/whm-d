import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_product_images_slot" AS ENUM('error-401-dark', 'error-401', 'error-404-dark', 'error-404', 'box-s', 'box-m', 'box-l', 'box-xl', 'item-bicycle', 'item-clothing', 'item-furniture', 'item-photo-placeholder-dark', 'item-photo-placeholder', 'item-luggage', 'onboarding-pickup', 'onboarding-safe-storage', 'onboarding-return', 'item-other', 'item-painting', 'warehouse-self-service', 'request-confirmed', 'intake-courier-pickup', 'courier-full-service', 'intake-self-pack');
  CREATE TABLE "product_images" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "slot" "enum_product_images_slot" NOT NULL,
    "prefix" varchar DEFAULT 'whm/product-images',
    "_objectkey" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "url" varchar,
    "thumbnail_u_r_l" varchar,
    "filename" varchar,
    "mime_type" varchar,
    "filesize" numeric,
    "width" numeric,
    "height" numeric
  );

  CREATE UNIQUE INDEX "product_images_slot_idx" ON "product_images" USING btree ("slot");
  CREATE INDEX "product_images_updated_at_idx" ON "product_images" USING btree ("updated_at");
  CREATE INDEX "product_images_created_at_idx" ON "product_images" USING btree ("created_at");
  CREATE UNIQUE INDEX "product_images_filename_idx" ON "product_images" USING btree ("filename");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "product_images" CASCADE;
  DROP TYPE "public"."enum_product_images_slot";`)
}
