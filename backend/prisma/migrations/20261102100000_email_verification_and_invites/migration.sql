-- AlterTable
ALTER TABLE "users" ADD COLUMN "emailverifiedat" TIMESTAMP(3);

-- CreateTable: single-use links sent by e-mail (verification, invitation, password reset)
CREATE TABLE "auth_tokens" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tokenhash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "userid" TEXT,
    "clientid" TEXT,
    "createdbyid" TEXT,
    "expiresat" TIMESTAMP(3) NOT NULL,
    "usedat" TIMESTAMP(3),
    "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "auth_tokens_tokenhash_key" ON "auth_tokens"("tokenhash");
CREATE INDEX "auth_tokens_email_idx" ON "auth_tokens"("email");
CREATE INDEX "auth_tokens_clientid_idx" ON "auth_tokens"("clientid");

-- Accounts that existed before verification keep working.
UPDATE "users" SET "emailverifiedat" = COALESCE("createdat", CURRENT_TIMESTAMP) WHERE "emailverifiedat" IS NULL;
