export { fetchWithTimeout }

import { linkAbortSignals } from '../../utils/linkAbortSignals.js'

// Bound a `fetch()` by an error timeout so a Client Routing navigation cannot hang forever on a flaky endpoint.
// - The returned signal is linked to the navigation signal: navigating away still aborts the request.
// - When `errorTimeout === false`, no watchdog is installed (the navigation signal alone applies).
async function fetchWithTimeout(
  url: string,
  navigationSignal: AbortSignal,
  errorTimeout: number | false,
): Promise<Response> {
  if (errorTimeout === false || errorTimeout === Infinity) {
    return fetch(url, { signal: navigationSignal })
  }
  const timeoutController = linkAbortSignals([navigationSignal])
  const timer = setTimeout(() => timeoutController.abort(), errorTimeout)
  try {
    return await fetch(url, { signal: timeoutController.signal })
  } finally {
    clearTimeout(timer)
  }
}
