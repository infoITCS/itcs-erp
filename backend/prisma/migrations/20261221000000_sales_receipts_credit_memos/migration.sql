ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'SALES_RECEIPT';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'CREDIT_MEMO';

DO $$ BEGIN
  CREATE TYPE "sales_receipt_status" AS ENUM ('DRAFT', 'POSTED', 'VOID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "credit_memo_status" AS ENUM ('DRAFT', 'POSTED', 'APPLIED', 'VOID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "sales_receipts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "receipt_number" VARCHAR(32) NOT NULL,
  "customer_id" UUID NOT NULL,
  "project_id" UUID,
  "bank_account_id" UUID,
  "journal_entry_id" UUID,
  "receipt_date" DATE NOT NULL,
  "method" "customer_payment_method" NOT NULL DEFAULT 'BANK_TRANSFER',
  "reference" VARCHAR(120),
  "currency_code" CHAR(3) NOT NULL,
  "exchange_rate_to_base" DECIMAL(19,8) NOT NULL DEFAULT 1,
  "base_currency_code" CHAR(3) NOT NULL,
  "subtotal" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "discount_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "tax_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total_base" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "notes" VARCHAR(4000),
  "status" "sales_receipt_status" NOT NULL DEFAULT 'DRAFT',
  "posted_at" TIMESTAMPTZ(6),
  "voided_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "sales_receipts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "sales_receipt_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "sales_receipt_id" UUID NOT NULL,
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
  CONSTRAINT "sales_receipt_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "credit_memos" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "credit_memo_number" VARCHAR(32) NOT NULL,
  "customer_id" UUID NOT NULL,
  "invoice_id" UUID,
  "project_id" UUID,
  "journal_entry_id" UUID,
  "credit_date" DATE NOT NULL,
  "reason" VARCHAR(240),
  "reference" VARCHAR(120),
  "currency_code" CHAR(3) NOT NULL,
  "exchange_rate_to_base" DECIMAL(19,8) NOT NULL DEFAULT 1,
  "base_currency_code" CHAR(3) NOT NULL,
  "subtotal" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "discount_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "tax_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total_base" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "applied_amount" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "restock_inventory" BOOLEAN NOT NULL DEFAULT false,
  "notes" VARCHAR(4000),
  "status" "credit_memo_status" NOT NULL DEFAULT 'DRAFT',
  "posted_at" TIMESTAMPTZ(6),
  "voided_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "credit_memos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "credit_memo_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "credit_memo_id" UUID NOT NULL,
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
  CONSTRAINT "credit_memo_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "credit_memo_applications" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "credit_memo_id" UUID NOT NULL,
  "invoice_id" UUID NOT NULL,
  "amount" DECIMAL(19,4) NOT NULL,
  "applied_date" DATE NOT NULL,
  "notes" VARCHAR(1000),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "credit_memo_applications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "sales_receipts_organization_id_receipt_number_key" ON "sales_receipts"("organization_id", "receipt_number");
CREATE INDEX IF NOT EXISTS "sales_receipts_organization_id_created_at_id_idx" ON "sales_receipts"("organization_id", "created_at", "id");
CREATE INDEX IF NOT EXISTS "sales_receipts_organization_id_status_receipt_date_idx" ON "sales_receipts"("organization_id", "status", "receipt_date");
CREATE INDEX IF NOT EXISTS "sales_receipts_organization_id_customer_id_receipt_date_idx" ON "sales_receipts"("organization_id", "customer_id", "receipt_date");
CREATE INDEX IF NOT EXISTS "sales_receipt_lines_organization_id_sales_receipt_id_sort_order_idx" ON "sales_receipt_lines"("organization_id", "sales_receipt_id", "sort_order");

CREATE UNIQUE INDEX IF NOT EXISTS "credit_memos_organization_id_credit_memo_number_key" ON "credit_memos"("organization_id", "credit_memo_number");
CREATE INDEX IF NOT EXISTS "credit_memos_organization_id_created_at_id_idx" ON "credit_memos"("organization_id", "created_at", "id");
CREATE INDEX IF NOT EXISTS "credit_memos_organization_id_status_credit_date_idx" ON "credit_memos"("organization_id", "status", "credit_date");
CREATE INDEX IF NOT EXISTS "credit_memos_organization_id_customer_id_credit_date_idx" ON "credit_memos"("organization_id", "customer_id", "credit_date");
CREATE INDEX IF NOT EXISTS "credit_memo_lines_organization_id_credit_memo_id_sort_order_idx" ON "credit_memo_lines"("organization_id", "credit_memo_id", "sort_order");
CREATE INDEX IF NOT EXISTS "credit_memo_applications_organization_id_credit_memo_id_idx" ON "credit_memo_applications"("organization_id", "credit_memo_id");
CREATE INDEX IF NOT EXISTS "credit_memo_applications_organization_id_invoice_id_idx" ON "credit_memo_applications"("organization_id", "invoice_id");

DO $$ BEGIN ALTER TABLE "sales_receipts" ADD CONSTRAINT "sales_receipts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipts" ADD CONSTRAINT "sales_receipts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipts" ADD CONSTRAINT "sales_receipts_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipts" ADD CONSTRAINT "sales_receipts_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipts" ADD CONSTRAINT "sales_receipts_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipts" ADD CONSTRAINT "sales_receipts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipts" ADD CONSTRAINT "sales_receipts_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "sales_receipt_lines" ADD CONSTRAINT "sales_receipt_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipt_lines" ADD CONSTRAINT "sales_receipt_lines_sales_receipt_id_fkey" FOREIGN KEY ("sales_receipt_id") REFERENCES "sales_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipt_lines" ADD CONSTRAINT "sales_receipt_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_receipt_lines" ADD CONSTRAINT "sales_receipt_lines_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "credit_memos" ADD CONSTRAINT "credit_memos_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memos" ADD CONSTRAINT "credit_memos_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memos" ADD CONSTRAINT "credit_memos_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memos" ADD CONSTRAINT "credit_memos_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memos" ADD CONSTRAINT "credit_memos_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memos" ADD CONSTRAINT "credit_memos_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memos" ADD CONSTRAINT "credit_memos_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "credit_memo_lines" ADD CONSTRAINT "credit_memo_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memo_lines" ADD CONSTRAINT "credit_memo_lines_credit_memo_id_fkey" FOREIGN KEY ("credit_memo_id") REFERENCES "credit_memos"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memo_lines" ADD CONSTRAINT "credit_memo_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memo_lines" ADD CONSTRAINT "credit_memo_lines_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "credit_memo_applications" ADD CONSTRAINT "credit_memo_applications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memo_applications" ADD CONSTRAINT "credit_memo_applications_credit_memo_id_fkey" FOREIGN KEY ("credit_memo_id") REFERENCES "credit_memos"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memo_applications" ADD CONSTRAINT "credit_memo_applications_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_memo_applications" ADD CONSTRAINT "credit_memo_applications_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
