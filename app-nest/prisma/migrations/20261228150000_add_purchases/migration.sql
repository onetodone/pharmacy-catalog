-- CreateTable
CREATE TABLE "purchases" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "customerId" INTEGER NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "purchaseId" INTEGER,
ADD COLUMN "refundedAt" TIMESTAMP(3);

-- Every existing order becomes a purchase of its own, under the same id.
INSERT INTO "purchases" ("id", "code", "customerId", "paymentStatus", "note", "createdAt", "updatedAt")
SELECT "id", 'ORD-' || LPAD("id"::text, GREATEST(5, LENGTH("id"::text)), '0'), "customerId", "paymentStatus", "note", "createdAt", "updatedAt"
FROM "orders";

UPDATE "orders" SET "purchaseId" = "id";
UPDATE "orders" SET "refundedAt" = "updatedAt" WHERE "status" = 'CANCELLED' AND "paymentStatus" = 'PAID';

SELECT setval('"purchases_id_seq"', (SELECT MAX("id") FROM "purchases")) WHERE EXISTS (SELECT 1 FROM "purchases");

ALTER TABLE "orders" ALTER COLUMN "purchaseId" SET NOT NULL,
DROP COLUMN "note",
DROP COLUMN "paymentStatus";

-- CreateIndex
CREATE UNIQUE INDEX "purchases_code_key" ON "purchases"("code");

-- CreateIndex
CREATE INDEX "purchases_customerId_idx" ON "purchases"("customerId");

-- CreateIndex
CREATE INDEX "orders_purchaseId_idx" ON "orders"("purchaseId");

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
