import "./environment.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { createApp } from "./api/app.js";

const port = Number(process.env.API_PORT ?? 3001);
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});
const app = createApp(prisma);

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
