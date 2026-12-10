import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'

interface MockResponse {
  status?: number
  body: unknown
}

export type Handler = (body: unknown) => MockResponse

export function mockApi(handlers: Map<string, Handler>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url)
    const route = `${init?.method ?? 'GET'} ${pathname}`
    const handler = handlers.get(route)
    if (!handler) throw new Error(`Unexpected request: ${route}`)
    const { status = 200, body } = handler(
      typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    )
    return new Response(JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export function renderWithQueryClient(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

export function requestBodies(
  fetchMock: ReturnType<typeof mockApi>,
  pathname: string,
) {
  return fetchMock.mock.calls
    .filter(
      ([url, init]) =>
        init?.method === 'POST' && new URL(url).pathname === pathname,
    )
    .map(([, init]) => JSON.parse(init?.body as string) as unknown)
}
