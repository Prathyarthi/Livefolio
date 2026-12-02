-- AlterTable
ALTER TABLE "organizations" ADD COLUMN "email" TEXT;
ALTER TABLE "organizations" ADD COLUMN "phone" TEXT;
ALTER TABLE "organizations" ADD COLUMN "address" TEXT;
ALTER TABLE "organizations" ADD COLUMN "industry" TEXT;
ALTER TABLE "organizations" ADD COLUMN "productsServices" TEXT;
ALTER TABLE "organizations" ADD COLUMN "additionalInfo" TEXT;
ALTER TABLE "organizations" ADD COLUMN "socialLinks" JSONB NOT NULL DEFAULT '[]';
