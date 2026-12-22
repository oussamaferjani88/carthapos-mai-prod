-- AlterTable
ALTER TABLE "bi_processing_jobs" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "clientid" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'RUN',
ADD COLUMN     "lockedat" TIMESTAMP(3),
ADD COLUMN     "lockedby" TEXT,
ADD COLUMN     "maxattempts" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "nextrunat" TIMESTAMP(3),
ADD COLUMN     "result" JSONB;

-- CreateIndex
CREATE INDEX "bi_processing_jobs_status_nextrunat_idx" ON "bi_processing_jobs"("status", "nextrunat");


-- At most ONE running ETL job per client: two loads of the same tenant would race on its
-- warehouse snapshot. The queue's claim fails on this index instead of running both.
CREATE UNIQUE INDEX "bi_processing_jobs_one_running_per_client" ON "bi_processing_jobs" ("clientid") WHERE "status" = 'RUNNING';

-- Existing jobs: the client of their upload.
UPDATE "bi_processing_jobs" j SET "clientid" = u."clientid" FROM "bi_uploads" u WHERE j."uploadid" = u."id" AND j."clientid" IS NULL;
