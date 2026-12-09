import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { expireOverdueOrders } from "./expire-orders.js";
import { startExpirationWorker } from "./expiration-worker.js";

vi.mock("./expire-orders.js", () => ({ expireOverdueOrders: vi.fn() }));

const prisma = {} as PrismaClient;
const expire = vi.mocked(expireOverdueOrders);

afterEach(() => {
  expire.mockReset();
  vi.useRealTimers();
});

describe("expiration worker", () => {
  it("waits for each sweep before scheduling the next", async () => {
    vi.useFakeTimers();
    let finish!: (result: { expiredCount: number }) => void;
    expire
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue({ expiredCount: 0 });
    const stop = startExpirationWorker(prisma, 10);

    await vi.advanceTimersByTimeAsync(100);
    expect(expire).toHaveBeenCalledTimes(1);

    finish({ expiredCount: 1 });
    await vi.advanceTimersByTimeAsync(10);
    expect(expire).toHaveBeenCalledTimes(2);
    await stop();
  });

  it("waits for an active sweep during shutdown and cancels future sweeps", async () => {
    vi.useFakeTimers();
    let finish!: (result: { expiredCount: number }) => void;
    expire.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const stop = startExpirationWorker(prisma, 10);
    const stopped = vi.fn();
    const shutdown = stop().then(stopped);

    await vi.advanceTimersByTimeAsync(100);
    expect(stopped).not.toHaveBeenCalled();

    finish({ expiredCount: 1 });
    await shutdown;
    await vi.advanceTimersByTimeAsync(100);
    expect(stopped).toHaveBeenCalledOnce();
    expect(expire).toHaveBeenCalledOnce();
  });

  it.each([0, NaN, 2_147_483_648])("rejects invalid timer interval %s", (interval) => {
    expect(() => startExpirationWorker(prisma, interval)).toThrow("EXPIRATION_INTERVAL_MS");
    expect(expire).not.toHaveBeenCalled();
  });
});
