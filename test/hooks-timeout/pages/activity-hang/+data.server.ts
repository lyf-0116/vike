export { data }

import type { PageContextServer } from '../../renderer/types'

// Simulates the flaky activity API: it never responds, but it cooperates with the abort signal.
// - A cooperative hook lets us assert that the timeout/disconnect actually releases the upstream work.
function data(pageContext: PageContextServer): Promise<never> {
  return new Promise((_resolve, reject) => {
    pageContext.abortSignal.addEventListener('abort', () => {
      reject(pageContext.abortSignal.reason)
    })
  })
}
