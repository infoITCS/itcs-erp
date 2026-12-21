DO $$ BEGIN CREATE TYPE "invoice_sale_category" AS ENUM ('DSR','STM','REF','EXC','WEB','TEN','VND','CHN','INB','EVT','ACC','BDM'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "wht_type" AS ENUM ('NONE','INCOME_TAX','SALES_TAX','BOTH'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "credit_card_txn_direction" AS ENUM ('CHARGE','SETTLEMENT','REFUND'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "credit_card_txn_status" AS ENUM ('UNLINKED','LINKED','POSTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "sale_category" "invoice_sale_category" NOT NULL DEFAULT 'DSR';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "naming_mode" VARCHAR(24) NOT NULL DEFAULT 'CINV_CATEGORY';

ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "wht_type" "wht_type" NOT NULL DEFAULT 'NONE';
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "wht_income_tax_amount" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "wht_sales_tax_amount" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "wht_total_amount" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "wht_expense_id" UUID;

ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "invoice_id" UUID;

ALTER TABLE "bank_transactions" ADD COLUMN IF NOT EXISTS "bank_format" VARCHAR(32);
ALTER TABLE "bank_transactions" ADD COLUMN IF NOT EXISTS "linked_entity_type" VARCHAR(32);
ALTER TABLE "bank_transactions" ADD COLUMN IF NOT EXISTS "linked_entity_id" UUID;
ALTER TABLE "bank_transactions" ADD COLUMN IF NOT EXISTS "linked_entity_label" VARCHAR(160);
ALTER TABLE "bank_transactions" ADD COLUMN IF NOT EXISTS "task_id" UUID;
ALTER TABLE "bank_transactions" ADD COLUMN IF NOT EXISTS "reconciled_at" TIMESTAMPTZ(6);
ALTER TABLE "bank_transactions" ADD COLUMN IF NOT EXISTS "reconciled_by_id" UUID;

CREATE TABLE IF NOT EXISTS "credit_card_accounts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "gl_account_id" UUID NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "issuer_bank" VARCHAR(160) NOT NULL,
  "card_last4" VARCHAR(8) NOT NULL,
  "currency_code" CHAR(3) NOT NULL,
  "credit_limit" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "credit_card_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "credit_card_transactions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "card_account_id" UUID NOT NULL,
  "journal_entry_id" UUID,
  "transaction_date" DATE NOT NULL,
  "merchant" VARCHAR(200) NOT NULL,
  "description" VARCHAR(500),
  "reference" VARCHAR(120),
  "direction" "credit_card_txn_direction" NOT NULL DEFAULT 'CHARGE',
  "amount" DECIMAL(19,4) NOT NULL,
  "currency_code" CHAR(3) NOT NULL,
  "linked_entity_type" VARCHAR(32),
  "linked_entity_id" UUID,
  "linked_entity_label" VARCHAR(160),
  "status" "credit_card_txn_status" NOT NULL DEFAULT 'UNLINKED',
  "posted_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "credit_card_transactions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "credit_card_accounts_organization_id_is_active_idx" ON "credit_card_accounts"("organization_id", "is_active");
CREATE INDEX IF NOT EXISTS "credit_card_transactions_organization_id_card_account_id_transaction_date_idx" ON "credit_card_transactions"("organization_id", "card_account_id", "transaction_date");
CREATE INDEX IF NOT EXISTS "credit_card_transactions_organization_id_status_idx" ON "credit_card_transactions"("organization_id", "status");

DO $$ BEGIN ALTER TABLE "payments" ADD CONSTRAINT "payments_wht_expense_id_fkey" FOREIGN KEY ("wht_expense_id") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "expenses" ADD CONSTRAINT "expenses_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "credit_card_accounts" ADD CONSTRAINT "credit_card_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_accounts" ADD CONSTRAINT "credit_card_accounts_gl_account_id_fkey" FOREIGN KEY ("gl_account_id") REFERENCES "accounting_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_accounts" ADD CONSTRAINT "credit_card_accounts_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_accounts" ADD CONSTRAINT "credit_card_accounts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_accounts" ADD CONSTRAINT "credit_card_accounts_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "credit_card_transactions" ADD CONSTRAINT "credit_card_transactions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_transactions" ADD CONSTRAINT "credit_card_transactions_card_account_id_fkey" FOREIGN KEY ("card_account_id") REFERENCES "credit_card_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_transactions" ADD CONSTRAINT "credit_card_transactions_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_transactions" ADD CONSTRAINT "credit_card_transactions_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_transactions" ADD CONSTRAINT "credit_card_transactions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "credit_card_transactions" ADD CONSTRAINT "credit_card_transactions_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
