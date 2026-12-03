-- CreateTable
CREATE TABLE "pricing_calculations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "customer_id" UUID,
    "contact_id" UUID,
    "opportunity_id" UUID,
    "owner_user_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "settings" JSONB NOT NULL,
    "lines" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "notes" VARCHAR(4000),
    "quote_id" UUID,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pricing_calculations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pricing_calculations_organization_id_created_at_id_idx" ON "pricing_calculations"("organization_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "pricing_calculations_organization_id_customer_id_created_at_idx" ON "pricing_calculations"("organization_id", "customer_id", "created_at");

-- CreateIndex
CREATE INDEX "pricing_calculations_organization_id_owner_user_id_created_at_idx" ON "pricing_calculations"("organization_id", "owner_user_id", "created_at");
