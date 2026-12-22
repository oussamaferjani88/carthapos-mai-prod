-- AlterTable
ALTER TABLE "clients" ADD COLUMN "deletedat" TIMESTAMP(3),
ADD COLUMN "deletedbyid" TEXT,
ADD COLUMN "purgeafter" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "clients_purgeafter_idx" ON "clients"("purgeafter");
