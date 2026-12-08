BEGIN;

ALTER TABLE "Payment" ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "Payment_orderId_idempotencyKey_key"
    ON "Payment"("orderId", "idempotencyKey");

COMMIT;
