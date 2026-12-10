import { createPrisma, onShutdown } from './runtime.js'
import { startWorkers } from './workers.js'

const prisma = createPrisma()
const stopWorkers = startWorkers(prisma)
console.log('Workers started')

onShutdown('Worker', async () => {
  await stopWorkers()
  await prisma.$disconnect()
})
