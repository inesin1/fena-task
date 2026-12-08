CREATE TYPE "OrderStatus" AS ENUM ('pending', 'paid', 'expired', 'refunded');
CREATE TYPE "PaymentStatus" AS ENUM ('pending', 'succeeded', 'failed', 'expired');
CREATE TYPE "PaymentSimulation" AS ENUM ('success', 'failure');
CREATE TYPE "RefundStatus" AS ENUM ('pending', 'succeeded');
CREATE TYPE "NotificationStatus" AS ENUM ('pending', 'processing', 'succeeded', 'failed');

CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "deliveryCountry" "DeliveryCountry" NOT NULL,
    "currency" "OrderCurrency" NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'pending',
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'pending',
    "subtotalMinor" INTEGER NOT NULL,
    "discountMinor" INTEGER NOT NULL DEFAULT 0,
    "vatMinor" INTEGER NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "couponCode" TEXT,
    "couponPercentage" INTEGER,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Order_subtotalMinor_check" CHECK ("subtotalMinor" >= 0),
    CONSTRAINT "Order_discountMinor_check" CHECK ("discountMinor" >= 0),
    CONSTRAINT "Order_vatMinor_check" CHECK ("vatMinor" >= 0),
    CONSTRAINT "Order_totalMinor_check" CHECK ("totalMinor" >= 0),
    CONSTRAINT "Order_couponPercentage_check"
        CHECK ("couponPercentage" IS NULL OR ("couponPercentage" >= 1 AND "couponPercentage" <= 100))
);

CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "category" "ProductCategory",
    "quantity" INTEGER NOT NULL,
    "unitPriceMinor" INTEGER NOT NULL,
    "lineSubtotalMinor" INTEGER NOT NULL,
    "lineDiscountMinor" INTEGER NOT NULL DEFAULT 0,
    "lineVatMinor" INTEGER NOT NULL,
    "lineTotalMinor" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrderItem_quantity_check" CHECK ("quantity" > 0),
    CONSTRAINT "OrderItem_unitPriceMinor_check" CHECK ("unitPriceMinor" >= 0),
    CONSTRAINT "OrderItem_lineSubtotalMinor_check" CHECK ("lineSubtotalMinor" >= 0),
    CONSTRAINT "OrderItem_lineDiscountMinor_check" CHECK ("lineDiscountMinor" >= 0),
    CONSTRAINT "OrderItem_lineVatMinor_check" CHECK ("lineVatMinor" >= 0),
    CONSTRAINT "OrderItem_lineTotalMinor_check" CHECK ("lineTotalMinor" >= 0)
);

CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'pending',
    "attemptNumber" INTEGER NOT NULL,
    "simulatedResult" "PaymentSimulation",
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Payment_attemptNumber_check" CHECK ("attemptNumber" >= 1)
);

CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'pending',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'pending',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Notification_attemptCount_check" CHECK ("attemptCount" >= 0)
);

CREATE UNIQUE INDEX "OrderItem_orderId_productId_key"
    ON "OrderItem"("orderId", "productId");
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");
CREATE UNIQUE INDEX "Payment_orderId_attemptNumber_key"
    ON "Payment"("orderId", "attemptNumber");
CREATE UNIQUE INDEX "Refund_orderId_key" ON "Refund"("orderId");
CREATE INDEX "Notification_status_availableAt_idx"
    ON "Notification"("status", "availableAt");
CREATE INDEX "Order_customerId_createdAt_idx"
    ON "Order"("customerId", "createdAt");
CREATE INDEX "Order_status_expiresAt_idx"
    ON "Order"("status", "expiresAt");

ALTER TABLE "Order"
ADD CONSTRAINT "Order_customerId_fkey"
FOREIGN KEY ("customerId") REFERENCES "Customer"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OrderItem"
ADD CONSTRAINT "OrderItem_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "OrderItem_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payment"
ADD CONSTRAINT "Payment_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Refund"
ADD CONSTRAINT "Refund_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Notification"
ADD CONSTRAINT "Notification_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Product"
ADD CONSTRAINT "Product_inStock_check" CHECK ("inStock" >= 0);

ALTER TABLE "DiscountCoupon"
ADD CONSTRAINT "DiscountCoupon_discountPercentage_check"
CHECK ("discountPercentage" >= 1 AND "discountPercentage" <= 100);
