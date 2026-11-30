DO $$ BEGIN
  CREATE TYPE "vendor_quote_status" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'CONVERTED', 'EXPIRED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "expense_status" AS ENUM ('DRAFT', 'APPROVED', 'PARTIALLY_PAID', 'PAID', 'REJECTED', 'VOID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "journal_entry_status" AS ENUM ('DRAFT', 'POSTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "expense_payment_status" AS ENUM ('UNPAID', 'PARTIAL', 'PAID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'VENDOR_QUOTE';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'EXPENSE';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'JOURNAL_ENTRY';
ALTER TYPE "purchase_order_status" ADD VALUE IF NOT EXISTS 'PARTIALLY_BILLED';

ALTER TABLE "organizations"
  ADD COLUMN IF NOT EXISTS "purchase_quantity_tolerance_percent" DECIMAL(7,4) NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS "purchase_price_tolerance_percent" DECIMAL(7,4) NOT NULL DEFAULT 5;

ALTER TABLE "vendor_bills" ADD COLUMN IF NOT EXISTS "goods_receipt_id" UUID;

CREATE TABLE IF NOT EXISTS "vendor_quotes" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "quote_number" VARCHAR(32) NOT NULL,
  "vendor_id" UUID NOT NULL,
  "source_vendor_quote_id" UUID,
  "converted_purchase_order_id" UUID,
  "owner_user_id" UUID NOT NULL,
  "status" "vendor_quote_status" NOT NULL DEFAULT 'DRAFT',
  "quote_date" DATE NOT NULL,
  "valid_until" DATE,
  "vendor_reference" VARCHAR(120),
  "currency_code" CHAR(3) NOT NULL,
  "exchange_rate_to_base" DECIMAL(19,8),
  "base_currency_code" CHAR(3),
  "payment_term_id" UUID,
  "subtotal" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "discount_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "tax_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total_base" DECIMAL(19,4),
  "notes" VARCHAR(4000),
  "terms" VARCHAR(4000),
  "sent_at" TIMESTAMPTZ(6),
  "accepted_at" TIMESTAMPTZ(6),
  "rejected_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "vendor_quotes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "vendor_quote_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "vendor_quote_id" UUID NOT NULL,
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
  "is_service" BOOLEAN NOT NULL DEFAULT false,
  "expense_account" VARCHAR(120),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "vendor_quote_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "expenses" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "expense_number" VARCHAR(32) NOT NULL,
  "vendor_id" UUID,
  "accounting_category_id" UUID,
  "owner_user_id" UUID NOT NULL,
  "status" "expense_status" NOT NULL DEFAULT 'DRAFT',
  "payment_status" "expense_payment_status" NOT NULL DEFAULT 'UNPAID',
  "expense_date" DATE NOT NULL,
  "due_date" DATE,
  "payee" VARCHAR(200) NOT NULL,
  "vendor_reference" VARCHAR(120),
  "currency_code" CHAR(3) NOT NULL,
  "exchange_rate_to_base" DECIMAL(19,8),
  "base_currency_code" CHAR(3),
  "payment_term_id" UUID,
  "payment_method" "vendor_payment_method",
  "bank_account" VARCHAR(120),
  "bank_reference" VARCHAR(120),
  "paid_date" DATE,
  "reconciled_at" TIMESTAMPTZ(6),
  "reconciliation_reference" VARCHAR(120),
  "subtotal" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "discount_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "tax_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "total_base" DECIMAL(19,4),
  "notes" VARCHAR(4000),
  "approved_at" TIMESTAMPTZ(6),
  "rejected_at" TIMESTAMPTZ(6),
  "voided_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "expense_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "expense_id" UUID NOT NULL,
  "product_id" UUID,
  "description" VARCHAR(1000) NOT NULL,
  "expense_account" VARCHAR(120),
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
  CONSTRAINT "expense_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "expense_attachments" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "expense_id" UUID NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "storage_key" VARCHAR(500) NOT NULL,
  "mime_type" VARCHAR(120) NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "sha256" VARCHAR(64) NOT NULL,
  "uploaded_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expense_attachments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "journal_entries" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "entry_number" VARCHAR(32) NOT NULL,
  "entry_date" DATE NOT NULL,
  "source_type" VARCHAR(64) NOT NULL,
  "source_id" UUID NOT NULL,
  "description" VARCHAR(1000),
  "currency_code" CHAR(3) NOT NULL,
  "status" "journal_entry_status" NOT NULL DEFAULT 'DRAFT',
  "debit_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "credit_total" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "posted_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "journal_lines" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "journal_entry_id" UUID NOT NULL,
  "account_code" VARCHAR(120) NOT NULL,
  "debit" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "credit" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "memo" VARCHAR(500),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "idempotency_records" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "scope" VARCHAR(64) NOT NULL,
  "key" VARCHAR(128) NOT NULL,
  "entity_type" VARCHAR(64) NOT NULL,
  "entity_id" UUID NOT NULL,
  "request_hash" VARCHAR(64) NOT NULL,
  "response" JSONB NOT NULL,
  "status_code" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "vendor_quotes_organization_id_quote_number_key" ON "vendor_quotes"("organization_id", "quote_number");
CREATE INDEX IF NOT EXISTS "vendor_quotes_organization_id_created_at_id_idx" ON "vendor_quotes"("organization_id", "created_at", "id");
CREATE INDEX IF NOT EXISTS "vendor_quotes_organization_id_status_created_at_idx" ON "vendor_quotes"("organization_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "vendor_quotes_organization_id_vendor_id_quote_date_idx" ON "vendor_quotes"("organization_id", "vendor_id", "quote_date");
CREATE INDEX IF NOT EXISTS "vendor_quotes_organization_id_converted_purchase_order_id_idx" ON "vendor_quotes"("organization_id", "converted_purchase_order_id");
CREATE INDEX IF NOT EXISTS "vendor_quote_lines_organization_id_vendor_quote_id_sort_ord_idx" ON "vendor_quote_lines"("organization_id", "vendor_quote_id", "sort_order");
CREATE UNIQUE INDEX IF NOT EXISTS "expenses_organization_id_expense_number_key" ON "expenses"("organization_id", "expense_number");
CREATE INDEX IF NOT EXISTS "expenses_organization_id_created_at_id_idx" ON "expenses"("organization_id", "created_at", "id");
CREATE INDEX IF NOT EXISTS "expenses_organization_id_status_created_at_idx" ON "expenses"("organization_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "expenses_organization_id_payment_status_expense_date_idx" ON "expenses"("organization_id", "payment_status", "expense_date");
CREATE INDEX IF NOT EXISTS "expenses_organization_id_vendor_id_idx" ON "expenses"("organization_id", "vendor_id");
CREATE INDEX IF NOT EXISTS "expense_lines_organization_id_expense_id_sort_order_idx" ON "expense_lines"("organization_id", "expense_id", "sort_order");
CREATE INDEX IF NOT EXISTS "expense_attachments_organization_id_expense_id_idx" ON "expense_attachments"("organization_id", "expense_id");
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_organization_id_entry_number_key" ON "journal_entries"("organization_id", "entry_number");
CREATE INDEX IF NOT EXISTS "journal_entries_organization_id_source_type_source_id_idx" ON "journal_entries"("organization_id", "source_type", "source_id");
CREATE INDEX IF NOT EXISTS "journal_entries_organization_id_entry_date_idx" ON "journal_entries"("organization_id", "entry_date");
CREATE INDEX IF NOT EXISTS "journal_lines_organization_id_journal_entry_id_sort_order_idx" ON "journal_lines"("organization_id", "journal_entry_id", "sort_order");
CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_records_organization_id_scope_key_key" ON "idempotency_records"("organization_id", "scope", "key");
CREATE INDEX IF NOT EXISTS "idempotency_records_organization_id_expires_at_idx" ON "idempotency_records"("organization_id", "expires_at");
CREATE INDEX IF NOT EXISTS "vendor_bills_organization_id_goods_receipt_id_idx" ON "vendor_bills"("organization_id", "goods_receipt_id");

DO $$ BEGIN
  ALTER TABLE "vendor_bills" ADD CONSTRAINT "vendor_bills_goods_receipt_id_fkey" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_source_vendor_quote_id_fkey" FOREIGN KEY ("source_vendor_quote_id") REFERENCES "vendor_quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_converted_purchase_order_id_fkey" FOREIGN KEY ("converted_purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_payment_term_id_fkey" FOREIGN KEY ("payment_term_id") REFERENCES "payment_terms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "vendor_quote_lines" ADD CONSTRAINT "vendor_quote_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quote_lines" ADD CONSTRAINT "vendor_quote_lines_vendor_quote_id_fkey" FOREIGN KEY ("vendor_quote_id") REFERENCES "vendor_quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quote_lines" ADD CONSTRAINT "vendor_quote_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_quote_lines" ADD CONSTRAINT "vendor_quote_lines_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_accounting_category_id_fkey" FOREIGN KEY ("accounting_category_id") REFERENCES "accounting_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_payment_term_id_fkey" FOREIGN KEY ("payment_term_id") REFERENCES "payment_terms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expenses" ADD CONSTRAINT "expenses_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "expense_attachments" ADD CONSTRAINT "expense_attachments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expense_attachments" ADD CONSTRAINT "expense_attachments_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "expense_attachments" ADD CONSTRAINT "expense_attachments_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
