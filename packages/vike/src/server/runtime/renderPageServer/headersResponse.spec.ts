import { describe, it, expect } from 'vitest'
import { resolveHeadersResponseFinal } from './headersResponse.js'

const pageContextsAborted: never[] = []

describe('resolveHeadersResponseFinal cache contract', () => {
  it('forces no-store on a 5xx response even when a page Cache-Control was set (R3.1/R3.2)', () => {
    const headersResponse = new Headers({ 'Cache-Control': 'max-age=300' })
    const headers = resolveHeadersResponseFinal({ headersResponse, pageContextsAborted }, 500)
    const cacheControl = headers.find(([key]) => key.toLowerCase() === 'cache-control')
    expect(cacheControl?.[1]).toBe('no-store, max-age=0')
  })

  it('keeps the configured Cache-Control for a successful 2xx response (R3.3)', () => {
    const headersResponse = new Headers({ 'Cache-Control': 'max-age=300' })
    const headers = resolveHeadersResponseFinal({ headersResponse, pageContextsAborted }, 200)
    const cacheControl = headers.find(([key]) => key.toLowerCase() === 'cache-control')
    expect(cacheControl?.[1]).toBe('max-age=300')
  })

  it('forces no-store for 404-style error statuses as well, preserving other headers', () => {
    const headersResponse = new Headers({
      'Cache-Control': 'max-age=300',
      'X-Test': 'kept',
    })
    const headers = resolveHeadersResponseFinal({ headersResponse, pageContextsAborted }, 503)
    expect(headers.find(([key]) => key.toLowerCase() === 'cache-control')?.[1]).toBe('no-store, max-age=0')
    expect(headers.find(([key]) => key.toLowerCase() === 'x-test')?.[1]).toBe('kept')
  })
})
