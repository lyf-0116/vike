export { linkAbortSignals }

// Return a signal that aborts when any of the given signals aborts (or when `controller.abort()` is called directly).
// - We don't use `AbortSignal.any()` because it isn't available in all runtimes Vike supports (older Node.js, older browsers).
// - The returned `controller` is what callers use to fire a timeout; the linked parent signals (e.g. `pageContext.abortSignal`) propagate their own abort.
function linkAbortSignals(parentSignals: AbortSignal[]): AbortController {
  const controller = new AbortController()
  parentSignals.forEach((signal) => {
    if (signal.aborted) {
      controller.abort(signal.reason)
    } else {
      signal.addEventListener(
        'abort',
        () => {
          controller.abort(signal.reason)
        },
        { once: true },
      )
    }
  })
  return controller
}
