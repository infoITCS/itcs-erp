ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "reseller_id" UUID;
CREATE INDEX IF NOT EXISTS "invoices_organization_id_reseller_id_idx" ON "invoices"("organization_id", "reseller_id");
DO $$ BEGIN ALTER TABLE "invoices" ADD CONSTRAINT "invoices_reseller_id_fkey" FOREIGN KEY ("reseller_id") REFERENCES "resellers"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
