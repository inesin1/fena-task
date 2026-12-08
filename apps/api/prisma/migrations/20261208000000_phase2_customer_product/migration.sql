CREATE TYPE "DeliveryCountry" AS ENUM ('GB', 'IE');
CREATE TYPE "OrderCurrency" AS ENUM ('GBP', 'EUR');
CREATE TYPE "ProductCategory" AS ENUM ('furniture', 'electronics');

CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "deliveryCountry" "DeliveryCountry" NOT NULL,
    "orderCurrency" "OrderCurrency" NOT NULL,
    "completedOrdersCount" INTEGER NOT NULL DEFAULT 0,
    "abandonedOrdersCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DiscountCoupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "expired" BOOLEAN NOT NULL DEFAULT false,
    "discountPercentage" INTEGER NOT NULL,
    "category" "ProductCategory",
    "customerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscountCoupon_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortDescription" TEXT NOT NULL,
    "inStock" INTEGER NOT NULL,
    "allowSellingWhenOutOfStock" BOOLEAN NOT NULL DEFAULT false,
    "category" "ProductCategory",
    "gbpMinor" INTEGER,
    "eurMinor" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Customer_email_key" ON "Customer"("email");
CREATE UNIQUE INDEX "DiscountCoupon_customerId_code_key" ON "DiscountCoupon"("customerId", "code");

ALTER TABLE "DiscountCoupon"
ADD CONSTRAINT "DiscountCoupon_customerId_fkey"
FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
