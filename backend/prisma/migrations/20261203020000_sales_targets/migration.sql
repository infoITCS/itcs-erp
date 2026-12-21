-- Salesperson targets used by the sales pipeline forecast.
CREATE TYPE "sales_target_period" AS ENUM ('MONTH', 'QUARTER', 'YEAR');

CREATE TABLE "sales_targets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "period_type" "sales_target_period" NOT NULL,
    "period_year" INTEGER NOT NULL,
    "period_number" INTEGER NOT NULL,
    "target_amount" DECIMAL(19,4) NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_targets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sales_targets_org_owner_period_key" ON "sales_targets"("organization_id", "owner_user_id", "period_type", "period_year", "period_number");
CREATE INDEX "sales_targets_org_period_idx" ON "sales_targets"("organization_id", "period_type", "period_year", "period_number");
CREATE INDEX "sales_targets_org_owner_period_idx" ON "sales_targets"("organization_id", "owner_user_id", "period_type", "period_year");

ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
