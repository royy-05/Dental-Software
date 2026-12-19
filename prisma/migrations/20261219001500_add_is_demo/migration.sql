-- AlterTable
ALTER TABLE "users" ADD COLUMN "is_demo" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "clinics" ADD COLUMN "is_demo" BOOLEAN NOT NULL DEFAULT false;
