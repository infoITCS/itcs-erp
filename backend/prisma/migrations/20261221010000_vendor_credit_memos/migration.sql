ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'VENDOR_CREDIT_MEMO';

DO $$ BEGIN
  CREATE TYPE "vendor_credit_memo_status" AS ENUM ('DRAFT', 'POSTED', 'APPLIED', 'VOID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "vendor_credit_memos" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "credit_memo_number" VARCHAR(32) NOT NULL,
  "vendor_id" UUID NOT NULL,
  "vendor_bill_id" UUID,
  "journal_entry_id" UUID,
  "credit_date" DATE NOT NULL,
  "reason" VARCHAR(240),
  "vendor_reference" VARCHAR(120),
  "currency_code" CHAR(3) NOT NULL,
  "exchange_rate_to_base" DECIMAL(19,8) NOT NULL DEFAULT 1,
  "base_currency_code" CHAR(3) NOT NULL,
  "subtotal" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "discount_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "tax_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total_base" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "applied_amount" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "return_inventory" BOOLEAN NOT NULL DEFAULT false,
  "notes" VARCHAR(4000),
  "status" "vendor_credit_memo_status" NOT NULL DEFAULT 'DRAFT',
  "posted_at" TIMESTAMPTZ(6),
  "voided_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "vendor_credit_memos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "vendor_credit_memo_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "vendor_credit_memo_id" UUID NOT NULL,
  "product_id" UUID,
  "product_code" VARCHAR(64),
  "product_name" VARCHAR(200) NOT NULL,
  "description" VARCHAR(1000),
  "unit_of_measure" VARCHAR(32),
  "quantity" DECIMAL(19,4) NOT NULL DEFAULT 1,
  "unit_price" DECIMAL(19,4) NOT NULL,
  "discount_percent" DECIMAL(7,4) NOT NULL DEFAULT 0,
  "tax_code_id" UUID,
  "tax_code" VARCHAR(32),
  "tax_rate" DECIMAL(7,4) NOT NULL DEFAULT 0,
  "line_subtotal" DECIMAL(19,4) NOT NULL,
  "line_discount" DECIMAL(19,4) NOT NULL,
  "line_tax" DECIMAL(19,4) NOT NULL,
  "line_total" DECIMAL(19,4) NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "vendor_credit_memo_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "vendor_credit_memo_applications" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "vendor_credit_memo_id" UUID NOT NULL,
  "vendor_bill_id" UUID NOT NULL,
  "amount" DECIMAL(19,4) NOT NULL,
  "applied_date" DATE NOT NULL,
  "notes" VARCHAR(1000),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_credit_memo_applications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "vendor_credit_memos_organization_id_credit_memo_number_key" ON "vendor_credit_memos"("organization_id", "credit_memo_number");
CREATE INDEX IF NOT EXISTS "vendor_credit_memos_organization_id_created_at_id_idx" ON "vendor_credit_memos"("organization_id", "created_at", "id");
CREATE INDEX IF NOT EXISTS "vendor_credit_memos_organization_id_status_credit_date_idx" ON "vendor_credit_memos"("organization_id", "status", "credit_date");
CREATE INDEX IF NOT EXISTS "vendor_credit_memos_organization_id_vendor_id_credit_date_idx" ON "vendor_credit_memos"("organization_id", "vendor_id", "credit_date");
CREATE INDEX IF NOT EXISTS "vendor_credit_memo_lines_organization_id_vendor_credit_memo_id_sort_order_idx" ON "vendor_credit_memo_lines"("organization_id", "vendor_credit_memo_id", "sort_order");
CREATE INDEX IF NOT EXISTS "vendor_credit_memo_applications_organization_id_vendor_credit_memo_id_idx" ON "vendor_credit_memo_applications"("organization_id", "vendor_credit_memo_id");
CREATE INDEX IF NOT EXISTS "vendor_credit_memo_applications_organization_id_vendor_bill_id_idx" ON "vendor_credit_memo_applications"("organization_id", "vendor_bill_id");

DO $$ BEGIN ALTER TABLE "vendor_credit_memos" ADD CONSTRAINT "vendor_credit_memos_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memos" ADD CONSTRAINT "vendor_credit_memos_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memos" ADD CONSTRAINT "vendor_credit_memos_vendor_bill_id_fkey" FOREIGN KEY ("vendor_bill_id") REFERENCES "vendor_bills"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memos" ADD CONSTRAINT "vendor_credit_memos_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memos" ADD CONSTRAINT "vendor_credit_memos_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memos" ADD CONSTRAINT "vendor_credit_memos_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memos" ADD CONSTRAINT "vendor_credit_memos_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "vendor_credit_memo_lines" ADD CONSTRAINT "vendor_credit_memo_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memo_lines" ADD CONSTRAINT "vendor_credit_memo_lines_vendor_credit_memo_id_fkey" FOREIGN KEY ("vendor_credit_memo_id") REFERENCES "vendor_credit_memos"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memo_lines" ADD CONSTRAINT "vendor_credit_memo_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memo_lines" ADD CONSTRAINT "vendor_credit_memo_lines_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "vendor_credit_memo_applications" ADD CONSTRAINT "vendor_credit_memo_applications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memo_applications" ADD CONSTRAINT "vendor_credit_memo_applications_vendor_credit_memo_id_fkey" FOREIGN KEY ("vendor_credit_memo_id") REFERENCES "vendor_credit_memos"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memo_applications" ADD CONSTRAINT "vendor_credit_memo_applications_vendor_bill_id_fkey" FOREIGN KEY ("vendor_bill_id") REFERENCES "vendor_bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "vendor_credit_memo_applications" ADD CONSTRAINT "vendor_credit_memo_applications_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
