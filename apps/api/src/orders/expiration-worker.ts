import type { PrismaClient } from "../../generated/prisma/client.js";
import { expireOverdueOrders } from "./expire-orders.js";

export function startExpirationWorker(
  prisma: PrismaClient,
  intervalMs = Number(process.env.EXPIRATION_INTERVAL_MS ?? 5_000),
) {
  if (!Number.isInteger(intervalMs) || intervalMs < 1 || intervalMs > 2_147_483_647) {
    throw new Error("EXPIRATION_INTERVAL_MS must be an integer between 1 and 2147483647");
  }

  let stopping = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void>;

  function run() {
    active = expireOverdueOrders(prisma)
      .then(() => undefined)
      .catch((error) => console.error("Expiration worker failed", error))
      .finally(() => {
        if (stopping) return;
        timer = setTimeout(run, intervalMs);
        timer.unref();
      });
  }

  run();
  return async () => {
    stopping = true;
    clearTimeout(timer);
    await active;
  };
}
