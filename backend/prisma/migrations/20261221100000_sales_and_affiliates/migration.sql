-- Sales of CarthaPOS recorded by the admin, and the commissions they earn (services/affiliate.js).
CREATE TABLE "client_purchases" (
    "id" TEXT NOT NULL,
    "clientid" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "soldat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "recordedbyid" TEXT,
    "cancelledat" TIMESTAMP(3),
    "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_purchases_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "client_purchases_clientid_idx" ON "client_purchases"("clientid");
ALTER TABLE "client_purchases" ADD CONSTRAINT "client_purchases_clientid_fkey" FOREIGN KEY ("clientid") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One setting per row; the value is JSON.
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedat" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- An affiliate's own rate (null = the general one).
ALTER TABLE "users" ADD COLUMN "commissionrate" DOUBLE PRECISION;

-- A commission belongs to one sale, and outlives the purge of the client who bought.
ALTER TABLE "referrals" ADD COLUMN "purchaseid" TEXT;
CREATE UNIQUE INDEX "referrals_purchaseid_key" ON "referrals"("purchaseid");
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_purchaseid_fkey" FOREIGN KEY ("purchaseid") REFERENCES "client_purchases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "referrals" ALTER COLUMN "referreduserid" DROP NOT NULL;
ALTER TABLE "referrals" DROP CONSTRAINT IF EXISTS "referrals_referreduserid_fkey";
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referreduserid_fkey" FOREIGN KEY ("referreduserid") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
