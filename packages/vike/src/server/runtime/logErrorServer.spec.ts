import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { logErrorServer } from './logErrorServer.js'
import { createHookTimeoutError } from '../../shared-server-client/hooks/hookTimeoutError.js'

describe('logErrorServer', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    errorSpy.mockRestore()
  })

  it('stays silent for a genuine client disconnect with no timeout (R4.2)', () => {
    const controller = new AbortController()
    controller.abort(new Error('aborted'))
    const pageContext = { abortSignal: controller.signal } as any
    // The error a signal-aware fetch rejects with on disconnect
    const disconnectError = controller.signal.reason
    logErrorServer(disconnectError, pageContext)
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('logs a hook timeout even when the request signal was aborted afterwards (R4.1)', () => {
    const controller = new AbortController()
    controller.abort(new Error('aborted'))
    const pageContext = { abortSignal: controller.signal } as any
    const timeoutError = createHookTimeoutError('data', '/pages/x/+data.ts', 500)
    logErrorServer(timeoutError, pageContext)
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain('timed out')
  })

  it('logs a given timeout error object only once (R5.2)', () => {
    const timeoutError = createHookTimeoutError('data', '/pages/x/+data.ts', 500)
    logErrorServer(timeoutError, null)
    logErrorServer(timeoutError, null)
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })
})
