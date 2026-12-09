import "./environment.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { createApp } from "./api/app.js";
import { startExpirationWorker } from "./orders/index.js";

const port = Number(process.env.API_PORT ?? 3001);
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});
const app = createApp(prisma);
const stopExpirationWorker = startExpirationWorker(prisma);

const server = app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});

let shuttingDown = false;

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;

    const serverClosed = new Promise<void>((resolve) => server.close(() => resolve()));
    void Promise.all([serverClosed, stopExpirationWorker()])
      .then(() => prisma.$disconnect())
      .catch((error) => {
        console.error("API shutdown failed", error);
        process.exitCode = 1;
      });
  });
}
