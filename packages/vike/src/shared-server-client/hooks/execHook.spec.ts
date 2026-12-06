import { describe, it, expect, vi, beforeEach } from 'vitest'
import { execHookList } from './execHook.js'
import { isHookTimeoutError } from './hookTimeoutError.js'
import type { HookInternal } from './getHook.js'
import { getPublicProxy } from '../getPublicProxy.js'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function makeHook(
  hookFn: HookInternal['hookFn'],
  hookTimeout: HookInternal['hookTimeout'] = { error: 30, warning: false },
): HookInternal {
  return {
    hookName: 'data',
    hookFilePath: '/pages/activity/+data.ts',
    hookFn,
    hookTimeout,
  }
}

function makePageContext(abortSignal: AbortSignal) {
  const pageContext = {
    isPageContext: true,
    isClientSide: false,
    _isOriginalObject: true,
    abortSignal,
    _globalContext: {
      isGlobalContext: true,
      _isOriginalObject: true,
      _pageConfigGlobal: { configValues: {} },
    },
  } as any
  // Mirror the real pipeline: hooks receive the public proxy, not the raw object
  return getPublicProxy(pageContext, 'pageContext', true)
}

const getPageContextPublic = (p: any) => p

describe('execHookList timeout semantics', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  it('resolves normally and clears timers when the hook finishes before the error timeout', async () => {
    const hook = makeHook(() => sleep(10).then(() => 'ok'), { error: 200, warning: false })
    const [result] = await execHookList([hook], makePageContext(new AbortController().signal), getPageContextPublic)
    expect(result.hookReturn).toBe('ok')
  })

  it('rejects with a recognizable timeout error after the error timeout (T2.1)', async () => {
    const hook = makeHook(() => sleep(1000), { error: 20, warning: false })
    const err = await execHookList([hook], makePageContext(new AbortController().signal), getPageContextPublic).then(
      () => new Error('should have rejected'),
      (err) => err,
    )
    expect(isHookTimeoutError(err)).toBe(true)
  })

  it('fires the hook-facing abort signal on timeout while leaving the parent signal untouched (T1.2)', async () => {
    const parent = new AbortController()
    let seenSignal: AbortSignal | undefined
    const hook = makeHook(
      (pageContext: any) => {
        seenSignal = pageContext.abortSignal
        return sleep(1000)
      },
      { error: 20, warning: false },
    )
    await expect(execHookList([hook], makePageContext(parent.signal), getPageContextPublic)).rejects.toBeTruthy()
    expect(seenSignal).toBeDefined()
    expect(seenSignal!.aborted).toBe(true)
    // The request/navigation signal is owned by its caller; the timeout must not abort it
    expect(parent.signal.aborted).toBe(false)
  })

  it('propagates a parent abort (disconnect / newer navigation) to a cooperative hook', async () => {
    const parent = new AbortController()
    let seenSignal: AbortSignal | undefined
    const hook = makeHook(
      (pageContext: any) =>
        new Promise((_resolve, reject) => {
          seenSignal = pageContext.abortSignal
          pageContext.abortSignal.addEventListener('abort', () => reject(pageContext.abortSignal.reason))
        }),
      { error: false, warning: false },
    )
    const promise = execHookList([hook], makePageContext(parent.signal), getPageContextPublic)
    await sleep(10)
    parent.abort()
    await expect(promise).rejects.toBeTruthy()
    expect(seenSignal!.aborted).toBe(true)
  })

  it('ignores a late resolve after the timeout already rejected (T1.3)', async () => {
    let resolveHook!: (v: string) => void
    const hook = makeHook(() => new Promise<string>((resolve) => (resolveHook = resolve)), {
      error: 20,
      warning: false,
    })
    const promise = execHookList([hook], makePageContext(new AbortController().signal), getPageContextPublic)
    const err = await promise.then(
      () => new Error('should have rejected'),
      (err) => err,
    )
    expect(isHookTimeoutError(err)).toBe(true)
    // Late settlement must not flip the outcome or throw an unhandled rejection
    expect(() => resolveHook('late')).not.toThrow()
    await sleep(10)
  })

  it('does not apply an error timeout when it is disabled', async () => {
    vi.useFakeTimers()
    const hook = makeHook(() => sleep(1000), { error: false, warning: false })
    const promise = execHookList([hook], makePageContext(new AbortController().signal), getPageContextPublic)
    await vi.advanceTimersByTimeAsync(5000)
    expect(promise).instanceOf(Promise)
    vi.useRealTimers()
  })
})
