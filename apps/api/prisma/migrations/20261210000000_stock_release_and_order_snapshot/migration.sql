BEGIN;

ALTER TABLE "Order" ADD COLUMN "vatRateBasisPoints" INTEGER;
UPDATE "Order" SET "vatRateBasisPoints" = CASE "deliveryCountry" WHEN 'GB' THEN 2000 ELSE 2300 END;
ALTER TABLE "Order"
    ALTER COLUMN "vatRateBasisPoints" SET NOT NULL,
    ADD CONSTRAINT "Order_vatRateBasisPoints_check" CHECK ("vatRateBasisPoints" >= 0),
    ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "Order_customerId_idempotencyKey_key"
    ON "Order"("customerId", "idempotencyKey");

-- Existing orders keep their stock: how much they reserved is unknown.
ALTER TABLE "OrderItem" ADD COLUMN "reservedQuantity" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "OrderItem"
    ALTER COLUMN "reservedQuantity" DROP DEFAULT,
    ADD CONSTRAINT "OrderItem_reservedQuantity_check"
        CHECK ("reservedQuantity" >= 0 AND "reservedQuantity" <= "quantity");

COMMIT;
