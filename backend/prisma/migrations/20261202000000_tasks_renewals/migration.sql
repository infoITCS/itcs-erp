-- Delivery group: operational tasks and commercial renewals.
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'TASK';

-- Replace the legacy CRM task scaffold (unused, empty) with the Delivery task model.
DROP TABLE IF EXISTS "tasks" CASCADE;
DROP TYPE IF EXISTS "task_status";
DROP TYPE IF EXISTS "task_priority";

CREATE TYPE "task_status" AS ENUM ('TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED');
CREATE TYPE "task_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "renewal_type" AS ENUM ('SUBSCRIPTION', 'LICENSE', 'CONTRACT', 'MAINTENANCE', 'SUPPORT', 'WARRANTY', 'OTHER');
CREATE TYPE "renewal_status" AS ENUM ('DRAFT', 'ACTIVE', 'RENEWED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "renewal_billing_cycle" AS ENUM ('MONTHLY', 'QUARTERLY', 'SEMI_ANNUAL', 'ANNUAL', 'BIENNIAL', 'TRIENNIAL', 'ONE_TIME');

CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "task_number" VARCHAR(32) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(4000),
    "status" "task_status" NOT NULL DEFAULT 'TODO',
    "priority" "task_priority" NOT NULL DEFAULT 'MEDIUM',
    "assigned_user_id" UUID NOT NULL,
    "customer_id" UUID,
    "contact_id" UUID,
    "project_id" UUID,
    "start_date" DATE,
    "due_date" DATE,
    "completed_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tasks_organization_id_task_number_key" ON "tasks"("organization_id", "task_number");
CREATE INDEX "tasks_organization_id_created_at_id_idx" ON "tasks"("organization_id", "created_at", "id");
CREATE INDEX "tasks_organization_id_status_created_at_idx" ON "tasks"("organization_id", "status", "created_at");
CREATE INDEX "tasks_organization_id_assigned_user_id_status_idx" ON "tasks"("organization_id", "assigned_user_id", "status");
CREATE INDEX "tasks_organization_id_customer_id_created_at_idx" ON "tasks"("organization_id", "customer_id", "created_at");
CREATE INDEX "tasks_organization_id_project_id_status_idx" ON "tasks"("organization_id", "project_id", "status");
CREATE INDEX "tasks_organization_id_due_date_idx" ON "tasks"("organization_id", "due_date");

ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_user_id_fkey" FOREIGN KEY ("assigned_user_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE RESTRICT;

CREATE TABLE "renewals" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renewal_number" VARCHAR(32) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(4000),
    "type" "renewal_type" NOT NULL DEFAULT 'SUBSCRIPTION',
    "status" "renewal_status" NOT NULL DEFAULT 'DRAFT',
    "customer_id" UUID NOT NULL,
    "contact_id" UUID,
    "project_id" UUID,
    "product_id" UUID,
    "invoice_id" UUID,
    "owner_user_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "quantity" DECIMAL(19,4) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(19,4) NOT NULL DEFAULT 0,
    "total_value" DECIMAL(19,4) NOT NULL DEFAULT 0,
    "billing_cycle" "renewal_billing_cycle" NOT NULL DEFAULT 'ANNUAL',
    "start_date" DATE NOT NULL,
    "expiry_date" DATE NOT NULL,
    "notice_days" INTEGER NOT NULL DEFAULT 30,
    "auto_renew" BOOLEAN NOT NULL DEFAULT false,
    "last_renewed_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "renewals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "renewals_organization_id_renewal_number_key" ON "renewals"("organization_id", "renewal_number");
CREATE INDEX "renewals_organization_id_created_at_id_idx" ON "renewals"("organization_id", "created_at", "id");
CREATE INDEX "renewals_organization_id_status_created_at_idx" ON "renewals"("organization_id", "status", "created_at");
CREATE INDEX "renewals_organization_id_customer_id_created_at_idx" ON "renewals"("organization_id", "customer_id", "created_at");
CREATE INDEX "renewals_organization_id_owner_user_id_status_idx" ON "renewals"("organization_id", "owner_user_id", "status");
CREATE INDEX "renewals_organization_id_expiry_date_idx" ON "renewals"("organization_id", "expiry_date");
CREATE INDEX "renewals_organization_id_project_id_idx" ON "renewals"("organization_id", "project_id");

ALTER TABLE "renewals" ADD CONSTRAINT "renewals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
