import { describe, it, expect } from 'vitest'
import { linkAbortSignals } from './linkAbortSignals.js'

describe('linkAbortSignals', () => {
  it('aborts when a parent signal aborts and propagates the reason', () => {
    const parent = new AbortController()
    const linked = linkAbortSignals([parent.signal])
    const reason = new Error('upstream gone')
    parent.abort(reason)
    expect(linked.signal.aborted).toBe(true)
    expect(linked.signal.reason).toBe(reason)
  })

  it('starts already aborted when given an already-aborted parent', () => {
    const parent = new AbortController()
    parent.abort()
    const linked = linkAbortSignals([parent.signal])
    expect(linked.signal.aborted).toBe(true)
  })

  it('aborts from any of several parents', () => {
    const parent1 = new AbortController()
    const parent2 = new AbortController()
    const linked = linkAbortSignals([parent1.signal, parent2.signal])
    parent2.abort()
    expect(linked.signal.aborted).toBe(true)
    expect(parent1.signal.aborted).toBe(false)
  })

  it('can be aborted independently (timeout fire) without touching the parent', () => {
    const parent = new AbortController()
    const linked = linkAbortSignals([parent.signal])
    linked.abort()
    expect(linked.signal.aborted).toBe(true)
    expect(parent.signal.aborted).toBe(false)
  })
})
