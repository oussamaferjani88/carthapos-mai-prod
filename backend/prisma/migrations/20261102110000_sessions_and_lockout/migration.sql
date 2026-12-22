-- AlterTable
ALTER TABLE "users" ADD COLUMN "tokenversion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "failedlogincount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lockeduntil" TIMESTAMP(3),
ADD COLUMN "passwordchangedat" TIMESTAMP(3);

-- CreateTable: sessions ended before their token expired
CREATE TABLE "revoked_tokens" (
    "jti" TEXT NOT NULL,
    "userid" TEXT NOT NULL,
    "expiresat" TIMESTAMP(3) NOT NULL,
    "revokedat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revoked_tokens_pkey" PRIMARY KEY ("jti")
);
CREATE INDEX "revoked_tokens_expiresat_idx" ON "revoked_tokens"("expiresat");
