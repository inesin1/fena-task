import dotenv from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

dotenv.config({ path: new URL("../../.env", import.meta.url) });
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  await prisma.notification.deleteMany();
  await prisma.refund.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.discountCoupon.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.product.deleteMany();

  await prisma.customer.createMany({
    data: [
      {
        id: "customer-gb-1",
        name: "Alice Morgan",
        email: "alice@example.com",
        deliveryCountry: "GB",
        orderCurrency: "GBP",
        completedOrdersCount: 3,
        abandonedOrdersCount: 1,
      },
      {
        id: "customer-ie-1",
        name: "Sean Kelly",
        email: "sean@example.com",
        deliveryCountry: "IE",
        orderCurrency: "EUR",
        completedOrdersCount: 1,
        abandonedOrdersCount: 2,
      },
    ],
  });

  await prisma.discountCoupon.createMany({
    data: [
      {
        code: "FURNITURE10",
        expired: false,
        discountPercentage: 10,
        category: "furniture",
        customerId: "customer-gb-1",
      },
      {
        code: "ALL15",
        expired: false,
        discountPercentage: 15,
        category: null,
        customerId: "customer-ie-1",
      },
      {
        code: "EXPIRED5",
        expired: true,
        discountPercentage: 5,
        category: null,
        customerId: "customer-gb-1",
      },
    ],
  });

  await prisma.product.createMany({
    data: [
      {
        id: "product-chair",
        name: "Oak Dining Chair",
        shortDescription: "Solid oak dining chair",
        inStock: 12,
        allowSellingWhenOutOfStock: false,
        category: "furniture",
        gbpMinor: 12999,
        eurMinor: 14999,
      },
      {
        id: "product-desk",
        name: "Standing Desk",
        shortDescription: "Height-adjustable desk",
        inStock: 4,
        allowSellingWhenOutOfStock: false,
        category: "furniture",
        gbpMinor: 39999,
        eurMinor: 45999,
      },
      {
        id: "product-headphones",
        name: "Wireless Headphones",
        shortDescription: "Noise-cancelling headphones",
        inStock: 20,
        allowSellingWhenOutOfStock: false,
        category: "electronics",
        gbpMinor: 8999,
        eurMinor: 9999,
      },
      {
        id: "product-monitor",
        name: "27-inch Monitor",
        shortDescription: "QHD office monitor",
        inStock: 0,
        allowSellingWhenOutOfStock: true,
        category: "electronics",
        gbpMinor: 24999,
        eurMinor: 27999,
      },
    ],
  });

  console.log("Seeded customers, coupons and products.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
