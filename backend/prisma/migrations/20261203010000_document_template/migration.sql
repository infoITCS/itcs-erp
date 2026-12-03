-- Organization-level document and print template shared by every role.
ALTER TABLE "organizations" ADD COLUMN "document_template" JSONB;
