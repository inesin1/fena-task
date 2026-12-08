BEGIN;

CREATE TYPE "OrderPaymentStatus" AS ENUM ('pending', 'succeeded', 'expired');

ALTER TABLE "Order" ALTER COLUMN "paymentStatus" DROP DEFAULT;

ALTER TABLE "Order"
    ALTER COLUMN "paymentStatus" TYPE "OrderPaymentStatus"
    USING (
        CASE WHEN "paymentStatus" = 'failed' THEN 'pending' ELSE "paymentStatus"::TEXT END
    )::"OrderPaymentStatus",
    ALTER COLUMN "paymentStatus" SET DEFAULT 'pending';

CREATE UNIQUE INDEX "Payment_succeeded_orderId_key"
    ON "Payment"("orderId") WHERE "status" = 'succeeded';

CREATE UNIQUE INDEX "Notification_orderId_key" ON "Notification"("orderId");

COMMIT;
