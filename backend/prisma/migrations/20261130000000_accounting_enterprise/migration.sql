DO $$ BEGIN
  CREATE TYPE "accounting_account_type" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "accounting_normal_balance" AS ENUM ('DEBIT', 'CREDIT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "bank_transaction_direction" AS ENUM ('DEBIT', 'CREDIT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "bank_transaction_status" AS ENUM ('PENDING', 'RECONCILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "bank_deposit_status" AS ENUM ('DRAFT', 'POSTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "bank_transfer_status" AS ENUM ('DRAFT', 'POSTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "accounting_receipt_status" AS ENUM ('DRAFT', 'POSTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "accounting_receipt_method" AS ENUM ('CASH', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'ONLINE', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'BANK_DEPOSIT';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'BANK_TRANSFER';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'ACCOUNTING_RECEIPT';

CREATE TABLE IF NOT EXISTS "accounting_accounts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "parent_id" UUID,
  "code" VARCHAR(32) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "account_type" "accounting_account_type" NOT NULL,
  "normal_balance" "accounting_normal_balance" NOT NULL DEFAULT 'DEBIT',
  "description" VARCHAR(500),
  "currency_code" CHAR(3) NOT NULL,
  "is_bank" BOOLEAN NOT NULL DEFAULT false,
  "is_cash" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "accounting_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "bank_accounts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "gl_account_id" UUID NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "bank_name" VARCHAR(160) NOT NULL,
  "account_number" VARCHAR(80) NOT NULL,
  "iban" VARCHAR(80),
  "branch" VARCHAR(120),
  "currency_code" CHAR(3) NOT NULL,
  "opening_balance" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "bank_transactions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "bank_account_id" UUID NOT NULL,
  "journal_entry_id" UUID,
  "transaction_date" DATE NOT NULL,
  "description" VARCHAR(300) NOT NULL,
  "reference" VARCHAR(120),
  "direction" "bank_transaction_direction" NOT NULL,
  "amount" DECIMAL(19,4) NOT NULL,
  "balance_after" DECIMAL(19,4) NOT NULL DEFAULT 0,
  "category" VARCHAR(120),
  "status" "bank_transaction_status" NOT NULL DEFAULT 'PENDING',
  "source_type" VARCHAR(64) NOT NULL,
  "source_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "bank_transactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "bank_deposits" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "deposit_number" VARCHAR(32) NOT NULL,
  "bank_account_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "journal_entry_id" UUID,
  "deposit_date" DATE NOT NULL,
  "payer_name" VARCHAR(160),
  "amount" DECIMAL(19,4) NOT NULL,
  "currency_code" CHAR(3) NOT NULL,
  "reference" VARCHAR(120),
  "notes" VARCHAR(2000),
  "status" "bank_deposit_status" NOT NULL DEFAULT 'DRAFT',
  "posted_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "bank_deposits_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "bank_transfers" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "transfer_number" VARCHAR(32) NOT NULL,
  "from_bank_account_id" UUID NOT NULL,
  "to_bank_account_id" UUID NOT NULL,
  "journal_entry_id" UUID,
  "transfer_date" DATE NOT NULL,
  "amount" DECIMAL(19,4) NOT NULL,
  "currency_code" CHAR(3) NOT NULL,
  "reference" VARCHAR(120),
  "notes" VARCHAR(2000),
  "status" "bank_transfer_status" NOT NULL DEFAULT 'DRAFT',
  "posted_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "bank_transfers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "accounting_receipts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "receipt_number" VARCHAR(32) NOT NULL,
  "account_id" UUID NOT NULL,
  "bank_account_id" UUID,
  "journal_entry_id" UUID,
  "receipt_date" DATE NOT NULL,
  "payer_name" VARCHAR(160) NOT NULL,
  "method" "accounting_receipt_method" NOT NULL,
  "amount" DECIMAL(19,4) NOT NULL,
  "currency_code" CHAR(3) NOT NULL,
  "reference" VARCHAR(120),
  "notes" VARCHAR(2000),
  "status" "accounting_receipt_status" NOT NULL DEFAULT 'DRAFT',
  "posted_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "updated_by_id" UUID NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "accounting_receipts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "accounting_accounts_organization_id_code_key" ON "accounting_accounts"("organization_id", "code");
CREATE INDEX IF NOT EXISTS "accounting_accounts_organization_id_account_type_is_active_idx" ON "accounting_accounts"("organization_id", "account_type", "is_active");
CREATE INDEX IF NOT EXISTS "accounting_accounts_organization_id_created_at_id_idx" ON "accounting_accounts"("organization_id", "created_at", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "bank_accounts_organization_id_account_number_key" ON "bank_accounts"("organization_id", "account_number");
CREATE INDEX IF NOT EXISTS "bank_accounts_organization_id_is_active_idx" ON "bank_accounts"("organization_id", "is_active");
CREATE INDEX IF NOT EXISTS "bank_transactions_organization_id_bank_account_id_transaction_date_idx" ON "bank_transactions"("organization_id", "bank_account_id", "transaction_date");
CREATE INDEX IF NOT EXISTS "bank_transactions_organization_id_status_idx" ON "bank_transactions"("organization_id", "status");
CREATE INDEX IF NOT EXISTS "bank_transactions_organization_id_source_type_source_id_idx" ON "bank_transactions"("organization_id", "source_type", "source_id");
CREATE INDEX IF NOT EXISTS "bank_transactions_organization_id_created_at_id_idx" ON "bank_transactions"("organization_id", "created_at", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "bank_deposits_organization_id_deposit_number_key" ON "bank_deposits"("organization_id", "deposit_number");
CREATE INDEX IF NOT EXISTS "bank_deposits_organization_id_deposit_date_idx" ON "bank_deposits"("organization_id", "deposit_date");
CREATE INDEX IF NOT EXISTS "bank_deposits_organization_id_created_at_id_idx" ON "bank_deposits"("organization_id", "created_at", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "bank_transfers_organization_id_transfer_number_key" ON "bank_transfers"("organization_id", "transfer_number");
CREATE INDEX IF NOT EXISTS "bank_transfers_organization_id_transfer_date_idx" ON "bank_transfers"("organization_id", "transfer_date");
CREATE INDEX IF NOT EXISTS "bank_transfers_organization_id_created_at_id_idx" ON "bank_transfers"("organization_id", "created_at", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "accounting_receipts_organization_id_receipt_number_key" ON "accounting_receipts"("organization_id", "receipt_number");
CREATE INDEX IF NOT EXISTS "accounting_receipts_organization_id_receipt_date_idx" ON "accounting_receipts"("organization_id", "receipt_date");
CREATE INDEX IF NOT EXISTS "accounting_receipts_organization_id_created_at_id_idx" ON "accounting_receipts"("organization_id", "created_at", "id");

DO $$ BEGIN
  ALTER TABLE "accounting_accounts" ADD CONSTRAINT "accounting_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "accounting_accounts" ADD CONSTRAINT "accounting_accounts_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "accounting_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "accounting_accounts" ADD CONSTRAINT "accounting_accounts_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_gl_account_id_fkey" FOREIGN KEY ("gl_account_id") REFERENCES "accounting_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "bank_deposits" ADD CONSTRAINT "bank_deposits_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_deposits" ADD CONSTRAINT "bank_deposits_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_deposits" ADD CONSTRAINT "bank_deposits_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounting_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_deposits" ADD CONSTRAINT "bank_deposits_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_deposits" ADD CONSTRAINT "bank_deposits_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_from_bank_account_id_fkey" FOREIGN KEY ("from_bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_to_bank_account_id_fkey" FOREIGN KEY ("to_bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "accounting_receipts" ADD CONSTRAINT "accounting_receipts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "accounting_receipts" ADD CONSTRAINT "accounting_receipts_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounting_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "accounting_receipts" ADD CONSTRAINT "accounting_receipts_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "accounting_receipts" ADD CONSTRAINT "accounting_receipts_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "accounting_receipts" ADD CONSTRAINT "accounting_receipts_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
