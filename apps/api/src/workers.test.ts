import { afterEach, describe, expect, it, vi } from 'vitest'
import { readPollingInterval, startPollingWorker } from './workers.js'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('polling worker', () => {
  it('should wait for each run before scheduling the next', async () => {
    vi.useFakeTimers()
    let finish!: () => void
    const run = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finish = resolve
        }),
      )
      .mockResolvedValue(undefined)
    const stop = startPollingWorker('Test', 10, run)

    await vi.advanceTimersByTimeAsync(100)
    expect(run).toHaveBeenCalledTimes(1)

    finish()
    await vi.advanceTimersByTimeAsync(10)
    expect(run).toHaveBeenCalledTimes(2)
    await stop()
  })

  it('should wait for an active run during shutdown and cancels future runs', async () => {
    vi.useFakeTimers()
    let finish!: () => void
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const stop = startPollingWorker('Test', 10, run)
    const stopped = vi.fn()
    const shutdown = stop().then(stopped)

    await vi.advanceTimersByTimeAsync(100)
    expect(stopped).not.toHaveBeenCalled()

    finish()
    await shutdown
    await vi.advanceTimersByTimeAsync(100)
    expect(stopped).toHaveBeenCalledOnce()
    expect(run).toHaveBeenCalledOnce()
  })

  it.each(['0', 'invalid', '2147483648'])(
    'should reject invalid intervals (%s)',
    (value) => {
      vi.stubEnv('TEST_INTERVAL_MS', value)
      expect(() => readPollingInterval('TEST_INTERVAL_MS')).toThrow(
        'TEST_INTERVAL_MS',
      )
    },
  )
})
