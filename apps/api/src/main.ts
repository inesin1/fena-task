import { createPrisma, onShutdown } from './runtime.js'
import { createApp } from './http/app.js'
import { startWorkers } from './workers.js'

const port = Number(process.env.API_PORT ?? 3001)
const prisma = createPrisma()
// Set RUN_WORKERS=false when workers run as a separate deployment (npm run worker).
const stopWorkers =
  process.env.RUN_WORKERS === 'false' ? null : startWorkers(prisma)

const server = createApp(prisma).listen(port, () => {
  console.log(`API listening on http://localhost:${port}`)
})

onShutdown('API', async () => {
  await Promise.all([
    new Promise<void>((resolve) => server.close(() => resolve())),
    stopWorkers?.(),
  ])
  await prisma.$disconnect()
})
