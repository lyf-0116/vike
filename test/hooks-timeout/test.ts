export { testRun as test }

import {
  run,
  page,
  test,
  expect,
  getServerUrl,
  fetchHtml,
  autoRetry,
  expectLog,
  partRegex,
  sleep,
} from '@brillout/test-e2e'

function testRun(cmd: 'pnpm run dev:server' | 'pnpm run prod') {
  const isProd = cmd === 'pnpm run prod'
  run(cmd, {
    // These logs are the behavior under test: the watchdog timeout (server) and the aborted navigation fetch (browser)
    tolerateError({ logText, logSource }) {
      // Dev mode prints the error as a multi-line block ("An error was thrown:" + the timeout message)
      if (
        logSource === 'stderr' &&
        (logText.includes('timed out') ||
          logText.includes('An error was thrown') ||
          logText.includes('hookTimeoutError') ||
          logText.includes('execHook.js') ||
          // Dev logs the 500 response line; it's the expected degraded outcome, asserted on directly below
          logText.includes('HTTP response'))
      )
        return true
      if (logSource === 'Browser Error' && (logText.includes('AbortError') || logText.includes('status of 500')))
        return true
      return false
    },
  })

  test('SSR timeout renders the error page with 5xx and no-store (R1/R3)', async () => {
    const start = Date.now()
    const response = await fetch(getServerUrl() + '/activity-hang')
    const elapsed = Date.now() - start

    // Bounded by the 500ms watchdog, not the gateway — well under the 30s default
    expect(elapsed).to.be.below(4000)
    expect(response.status).to.equal(500)
    expect(response.headers.get('cache-control')).to.equal('no-store, max-age=0')

    const html = await response.text()
    expect(html).to.contain('Error page')

    // R4.1/R4.3: the timeout leaves a recognizable server log line
    expectLog(partRegex`The data() hook defined by ${/.*/} timed out`, {
      filter: (log) => log.logSource === 'stderr',
    })
  })

  test('successful page keeps the configured 5-minute cache (R3.3)', async () => {
    const response = await fetch(getServerUrl() + '/')
    expect(response.status).to.equal(200)
    expect(response.headers.get('cache-control')).to.equal('public, max-age=300')
    expect(await response.text()).to.contain('Home')
  })

  test('one timeout runs the error page data hook exactly once (R5.1/R5.2)', async () => {
    const before = await getErrorPageRuns()
    await fetchHtml('/activity-hang').catch(() => {})
    await sleep(1000)
    // The timeout error is expected; mark it so the e2e runner doesn't treat it as an unexpected failure
    expectLog(partRegex`The data() hook defined by ${/.*/} timed out`, {
      filter: (log) => log.logSource === 'stderr',
    })
    await autoRetry(async () => {
      expect(await getErrorPageRuns()).to.equal(before + 1)
    })
  })

  test('client navigation gives up and shows the error page instead of spinning forever (R2)', async () => {
    await page.goto(getServerUrl() + '/')
    expect(await page.textContent('h1')).to.equal('Home')

    const navigationRequests: string[] = []
    const failedRequests: string[] = []
    const isNavigationDataRequest = (url: string) => {
      const { pathname } = new URL(url)
      // Prod Client Routing fetches the page's pageContext; dev resolves the data hook through the document request
      return pathname.endsWith('/index.pageContext.json') || pathname === '/activity-hang'
    }
    const onRequest = (request: { url(): string }) => {
      if (isNavigationDataRequest(request.url())) navigationRequests.push(request.url())
    }
    const onRequestFailed = (request: { url(): string; failure(): { errorText: string } | null }) => {
      if (isNavigationDataRequest(request.url())) failedRequests.push(request.failure()?.errorText ?? 'failed')
    }
    page.on('request', onRequest)
    page.on('requestfailed', onRequestFailed)

    await page.click('a[href="/activity-hang"]')

    // The navigation resolves to the error page within the watchdog (no perpetual skeleton)
    await autoRetry(
      async () => {
        expect(await page.textContent('h1')).to.equal('Error page')
      },
      { timeout: 8000 },
    )
    // The watchdog aborts the navigation request; the server-side timeout log is expected
    expectLog(partRegex`The data() hook defined by ${/.*/} timed out`, {
      filter: (log) => log.logSource === 'stderr',
    })
    page.off('request', onRequest)
    page.off('requestfailed', onRequestFailed)

    // The navigation's data request was issued exactly once — never stacked by repeat clicks
    expect(navigationRequests.length).to.equal(1)
    // In prod the watchdog aborts the fetch (net::ERR_ABORTED); in dev the document request completes with the 500
    if (isProd) expect(failedRequests.length).to.equal(1)
  })
}

async function getErrorPageRuns(): Promise<number> {
  const response = await fetch(getServerUrl() + '/__debug/error-page-runs')
  const { runs } = (await response.json()) as { runs: number }
  return runs
}
