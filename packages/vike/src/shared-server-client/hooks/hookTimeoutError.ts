export { createHookTimeoutError }
export { isHookTimeoutError }

import { getProjectError } from '../../utils/assert.js'
import { humanizeTime } from '../../utils/humanizeTime.js'
import { isObject } from '../../utils/isObject.js'

// Internal marker (not part of the public API): lets the logging and cache
// layers recognize that an error originates from a hook error timeout rather
// than a user abort or a client disconnect.
const hookTimeoutMarker = Symbol.for('vike.hookTimeout')

type HookTimeoutError = Error & { [hookTimeoutMarker]: true }

function createHookTimeoutError(hookName: string, hookFilePath: string, timeoutErr: number): Error {
  const err = getProjectError(
    `The ${hookName}() hook defined by ${hookFilePath} timed out: it didn't finish after ${humanizeTime(
      timeoutErr,
    )} (https://vike.dev/hooksTimeout)`,
  ) as HookTimeoutError
  err[hookTimeoutMarker] = true
  return err
}

function isHookTimeoutError(err: unknown): boolean {
  return isObject(err) && (err as Record<symbol, unknown>)[hookTimeoutMarker] === true
}
