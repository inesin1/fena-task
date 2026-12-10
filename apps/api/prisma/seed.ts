import { createPrisma } from '../src/runtime.js'

const prisma = createPrisma()

async function main() {
  const customers = prisma.customer.createMany({
    skipDuplicates: true,
    data: [
      {
        id: 'customer-gb-1',
        name: 'Alice Morgan',
        email: 'alice@example.com',
        deliveryCountry: 'GB',
        orderCurrency: 'GBP',
        completedOrdersCount: 3,
        abandonedOrdersCount: 1,
      },
      {
        id: 'customer-ie-1',
        name: 'Sean Kelly',
        email: 'sean@example.com',
        deliveryCountry: 'IE',
        orderCurrency: 'EUR',
        completedOrdersCount: 1,
        abandonedOrdersCount: 2,
      },
    ],
  })

  const coupons = prisma.discountCoupon.createMany({
    skipDuplicates: true,
    data: [
      {
        code: 'FURNITURE10',
        expired: false,
        discountPercentage: 10,
        category: 'furniture',
        customerId: 'customer-gb-1',
      },
      {
        code: 'ALL15',
        expired: false,
        discountPercentage: 15,
        category: null,
        customerId: 'customer-ie-1',
      },
      {
        code: 'EXPIRED5',
        expired: true,
        discountPercentage: 5,
        category: null,
        customerId: 'customer-gb-1',
      },
    ],
  })

  const products = prisma.product.createMany({
    skipDuplicates: true,
    data: [
      {
        id: 'product-chair',
        name: 'Oak Dining Chair',
        shortDescription: 'Solid oak dining chair',
        inStock: 12,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
        gbpMinor: 12999,
        eurMinor: 14999,
      },
      {
        id: 'product-desk',
        name: 'Standing Desk',
        shortDescription: 'Height-adjustable desk',
        inStock: 4,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
        gbpMinor: 39999,
        eurMinor: 45999,
      },
      {
        id: 'product-headphones',
        name: 'Wireless Headphones',
        shortDescription: 'Noise-cancelling headphones',
        inStock: 20,
        allowSellingWhenOutOfStock: false,
        category: 'electronics',
        gbpMinor: 8999,
        eurMinor: 9999,
      },
      {
        id: 'product-monitor',
        name: '27-inch Monitor',
        shortDescription: 'QHD office monitor',
        inStock: 0,
        allowSellingWhenOutOfStock: true,
        category: 'electronics',
        gbpMinor: 24999,
        eurMinor: 27999,
      },
      {
        id: 'product-notebook',
        name: 'Linen Notebook',
        shortDescription: 'A5 notebook, no category',
        inStock: 50,
        allowSellingWhenOutOfStock: false,
        category: null,
        gbpMinor: 1299,
        eurMinor: 1499,
      },
      {
        id: 'product-plug-adapter',
        name: 'UK Plug Adapter',
        shortDescription: 'Sold in GBP only',
        inStock: 30,
        allowSellingWhenOutOfStock: false,
        category: 'electronics',
        gbpMinor: 799,
        eurMinor: null,
      },
    ],
  })

  await prisma.$transaction([customers, coupons, products])

  console.log('Seeded customers, coupons and products.')
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
