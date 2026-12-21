-- AlterTable: Quote terms & assigned users
ALTER TABLE "quotes"
ADD COLUMN IF NOT EXISTS "terms_conditions" JSONB,
ADD COLUMN IF NOT EXISTS "assigned_user_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];

-- AlterTable: Invoice sales tax tracking & internal notes
ALTER TABLE "invoices"
ADD COLUMN IF NOT EXISTS "sales_tax_submitted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "tax_submission_date" DATE,
ADD COLUMN IF NOT EXISTS "tax_exchange_rate" DECIMAL(19, 8),
ADD COLUMN IF NOT EXISTS "internal_notes" VARCHAR(4000);

-- AlterTable: Expense project link
ALTER TABLE "expenses"
ADD COLUMN IF NOT EXISTS "project_id" UUID;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'expenses_project_id_fkey'
  ) THEN
    ALTER TABLE "expenses"
    ADD CONSTRAINT "expenses_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
