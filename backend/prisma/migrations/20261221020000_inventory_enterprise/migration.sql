ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'DELIVERY_NOTE';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'PICKING_LIST';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'INVENTORY_COUNT_SHEET';

DO $$ BEGIN CREATE TYPE "delivery_note_status" AS ENUM ('DRAFT', 'DISPATCHED', 'DELIVERED', 'VOID'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "picking_list_status" AS ENUM ('DRAFT', 'PICKING', 'PACKED', 'COMPLETED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "inventory_count_status" AS ENUM ('DRAFT', 'POSTED', 'VOID'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "delivery_notes" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "delivery_number" VARCHAR(32) NOT NULL,
  "sales_order_id" UUID,
  "customer_id" UUID NOT NULL,
  "delivery_date" DATE NOT NULL,
  "location" VARCHAR(120) NOT NULL DEFAULT 'MAIN',
  "carrier" VARCHAR(120),
  "tracking_number" VARCHAR(120),
  "notes" VARCHAR(2000),
  "status" "delivery_note_status" NOT NULL DEFAULT 'DRAFT',
  "dispatched_at" TIMESTAMPTZ(6),
  "delivered_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "delivery_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "delivery_note_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "delivery_note_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "product_code" VARCHAR(64),
  "product_name" VARCHAR(200) NOT NULL,
  "quantity" DECIMAL(19,4) NOT NULL,
  "notes" VARCHAR(500),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "delivery_note_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "picking_lists" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "picking_number" VARCHAR(32) NOT NULL,
  "sales_order_id" UUID,
  "customer_id" UUID,
  "assigned_user_id" UUID,
  "pick_date" DATE NOT NULL,
  "location" VARCHAR(120) NOT NULL DEFAULT 'MAIN',
  "notes" VARCHAR(2000),
  "status" "picking_list_status" NOT NULL DEFAULT 'DRAFT',
  "completed_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "picking_lists_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "picking_list_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "picking_list_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "product_code" VARCHAR(64),
  "product_name" VARCHAR(200) NOT NULL,
  "requested_qty" DECIMAL(19,4) NOT NULL,
  "picked_qty" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "bin_location" VARCHAR(120),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "picking_list_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "inventory_count_sheets" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "sheet_number" VARCHAR(32) NOT NULL,
  "count_date" DATE NOT NULL,
  "location" VARCHAR(120) NOT NULL DEFAULT 'MAIN',
  "notes" VARCHAR(2000),
  "status" "inventory_count_status" NOT NULL DEFAULT 'DRAFT',
  "posted_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "inventory_count_sheets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "inventory_count_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "count_sheet_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "product_code" VARCHAR(64),
  "product_name" VARCHAR(200) NOT NULL,
  "system_qty" DECIMAL(19,4) NOT NULL,
  "counted_qty" DECIMAL(19,4) NOT NULL,
  "variance_qty" DECIMAL(19,4) NOT NULL,
  "notes" VARCHAR(500),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "inventory_count_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "delivery_notes_organization_id_delivery_number_key" ON "delivery_notes"("organization_id", "delivery_number");
CREATE INDEX IF NOT EXISTS "delivery_notes_organization_id_status_delivery_date_idx" ON "delivery_notes"("organization_id", "status", "delivery_date");
CREATE INDEX IF NOT EXISTS "delivery_notes_organization_id_customer_id_idx" ON "delivery_notes"("organization_id", "customer_id");
CREATE INDEX IF NOT EXISTS "delivery_note_lines_organization_id_delivery_note_id_sort_order_idx" ON "delivery_note_lines"("organization_id", "delivery_note_id", "sort_order");

CREATE UNIQUE INDEX IF NOT EXISTS "picking_lists_organization_id_picking_number_key" ON "picking_lists"("organization_id", "picking_number");
CREATE INDEX IF NOT EXISTS "picking_lists_organization_id_status_pick_date_idx" ON "picking_lists"("organization_id", "status", "pick_date");
CREATE INDEX IF NOT EXISTS "picking_list_lines_organization_id_picking_list_id_sort_order_idx" ON "picking_list_lines"("organization_id", "picking_list_id", "sort_order");

CREATE UNIQUE INDEX IF NOT EXISTS "inventory_count_sheets_organization_id_sheet_number_key" ON "inventory_count_sheets"("organization_id", "sheet_number");
CREATE INDEX IF NOT EXISTS "inventory_count_sheets_organization_id_status_count_date_idx" ON "inventory_count_sheets"("organization_id", "status", "count_date");
CREATE INDEX IF NOT EXISTS "inventory_count_lines_organization_id_count_sheet_id_sort_order_idx" ON "inventory_count_lines"("organization_id", "count_sheet_id", "sort_order");

DO $$ BEGIN ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_delivery_note_id_fkey" FOREIGN KEY ("delivery_note_id") REFERENCES "delivery_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "picking_lists" ADD CONSTRAINT "picking_lists_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_lists" ADD CONSTRAINT "picking_lists_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_lists" ADD CONSTRAINT "picking_lists_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_lists" ADD CONSTRAINT "picking_lists_assigned_user_id_fkey" FOREIGN KEY ("assigned_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_lists" ADD CONSTRAINT "picking_lists_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_lists" ADD CONSTRAINT "picking_lists_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_list_lines" ADD CONSTRAINT "picking_list_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_list_lines" ADD CONSTRAINT "picking_list_lines_picking_list_id_fkey" FOREIGN KEY ("picking_list_id") REFERENCES "picking_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "picking_list_lines" ADD CONSTRAINT "picking_list_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "inventory_count_sheets" ADD CONSTRAINT "inventory_count_sheets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "inventory_count_sheets" ADD CONSTRAINT "inventory_count_sheets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "inventory_count_sheets" ADD CONSTRAINT "inventory_count_sheets_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "inventory_count_lines" ADD CONSTRAINT "inventory_count_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "inventory_count_lines" ADD CONSTRAINT "inventory_count_lines_count_sheet_id_fkey" FOREIGN KEY ("count_sheet_id") REFERENCES "inventory_count_sheets"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "inventory_count_lines" ADD CONSTRAINT "inventory_count_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
