import { describe, it, expect } from 'vitest'
import { createHookTimeoutError, isHookTimeoutError } from './hookTimeoutError.js'

describe('hookTimeoutError', () => {
  it('creates an error with a stable, hook-identifying message', () => {
    const err = createHookTimeoutError('data', '/pages/activity/+data.ts', 30 * 1000)
    expect(err.message).toContain('The data() hook defined by /pages/activity/+data.ts timed out')
    expect(err.message).toContain('30 seconds')
    expect(isHookTimeoutError(err)).toBe(true)
  })

  it('does not mark unrelated errors or non-objects', () => {
    expect(isHookTimeoutError(new Error('fetch failed'))).toBe(false)
    expect(isHookTimeoutError(null)).toBe(false)
    expect(isHookTimeoutError('boom')).toBe(false)
    expect(isHookTimeoutError(undefined)).toBe(false)
  })

  it('humanizes minute-scale durations', () => {
    const err = createHookTimeoutError('onBeforeRender', '/pages/x/+onBeforeRender.ts', 2 * 60 * 1000)
    expect(err.message).toContain("didn't finish after 2 minutes")
  })
})
