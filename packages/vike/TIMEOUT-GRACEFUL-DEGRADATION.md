# Data hook timeout & graceful degradation — correctness spec

Status: design (pre-implementation). Every requirement below is pinned to a
symptom observed in production and must be backed by a test that fails before
the implementation lands.

## 1. Symptoms mapped to required behavior

The incident report describes eight distinct failures. Each is given an ID so
tests can reference it.

### S1 — SSR request hangs until the gateway cuts it; user gets an unrelated blank page

Direct navigation to the SSR landing page hangs on the flaky data API. The
browser spinner never stops; eventually the gateway/proxy terminates the
connection and the browser shows its own blank/interstitial error, which has
nothing to do with the site.

Required:

- R1.1 The server-side `data()` hook is bounded by an *error timeout*
  (`hooksTimeout.data.error`, default 30s, already configured). When it fires,
  Vike must stop awaiting the hook and render the error page with a 5xx status
  instead of waiting for the gateway.
- R1.2 The timeout error must be *observable in logs* as a Vike error naming
  the hook and its file, distinguishable from a client disconnect (see S5).
- R1.3 Firing the timeout must also fire a timeout `AbortSignal` passed to the
  hook so a cooperative hook (`fetch(url, { signal })`) can release its
  upstream connection instead of leaking it until the API recovers.

### S2 — Client-side navigation: old page stays, skeleton spins forever, repeat clicks fire duplicate requests, client never gives up

In-site navigation uses Client Routing. The old page remains mounted while the
new page's data fetch is pending; nothing bounds the `.pageContext.json`
request or the client-side `data()` hook. Clicking again issues another
request; navigating away and back keeps the spinner.

Required:

- R2.1 Client-side hook execution shares the same `hooksTimeout` error
  timeout. When it fires on the client, the pending navigation fails
  deterministically instead of awaiting forever.
- R2.2 A failed navigation renders the error page; the previous page must not
  be left in a perpetual loading state with no resolution.
- R2.3 A timeout that fires must abort the in-flight `.pageContext.json`
  `fetch` and any signal-aware hook work via the navigation's
  `pageContext.abortSignal`, so a repeated click does not stack orphaned
  requests and connections are returned.

### S3 — Cached incomplete/error responses poison the 5-minute cache and survive API recovery

The page is configured with a 5-minute `Cache-Control`. After several runs the
direct-open page itself becomes the broken artifact, and the middle layer keeps
serving it after the API recovers.

Required:

- R3.1 Any response produced because the page failed to render (5xx status,
  including hook timeouts) must carry `Cache-Control: no-store, max-age=0`,
  overriding the page's configured `cacheControl`.
- R3.2 A response produced from a *timed-out* render must never be cached,
  regardless of the page's `cacheControl` setting.
- R3.3 Successful (2xx/3xx/4xx) responses keep the page-configured
  `Cache-Control` untouched.

### S4 — Client disconnect leaves no log line; the request looks like a user-closed tab

When the gateway cuts the request, `request.signal` aborts. Today the only
error that surfaces is an abort-signal error which `logErrorServer`
deliberately swallows, so the timed-out request leaves zero trace and cannot
be told apart from a genuine user navigation away.

Required:

- R4.1 A render whose *hook timeout* fired (R1.1) is logged as a timeout even
  if the client subsequently disconnects before the response is written.
  Timeout logging happens at timeout fire time, not at response-write time.
- R4.2 A genuine client disconnect with no prior timeout must remain silent
  (current behavior preserved — no error spam for users closing tabs).
- R4.3 Timeout errors and disconnect errors must be distinguishable in logs:
  the timeout message names the hook + "timed out"; a swallowed disconnect
  produces no error line.

### S5 — Navigation failure runs the error page's data hooks again; one timeout logs twice; the aborted segment keeps running in the background

When client navigation fails, the error page's own data hooks re-run from
scratch. One underlying timeout produces two log entries, and the original
hook promise keeps running, holding its connection.

Required:

- R5.1 When the server already rendered the error page's pageContext for the
  failing page, the client must reuse it (`_pageContextErrorPage`) and must not
  re-request or re-run server-side error-page hooks (already implemented for
  server errors; tests must pin it for the timeout path).
- R5.2 One hook timeout produces exactly one error log line per render on the
  server. Re-entry through the error page must not log the same failure twice.
- R5.3 When a hook times out, its underlying work is signaled to stop via the
  abort signal (R1.3). The framework cannot forcibly kill a non-cooperative
  hook, but it must not retain any reference that keeps its result relevant,
  and a late resolution after timeout must be ignored.

### S6 — No tests pin: what counts as failure, what the user sees, what is cacheable, whether the client gives up

Required: a test suite that pins R1–R5, covering both the server render path
and the Client Routing path.

## 2. Behavioral contract

### 2.1 Timeout mechanics

- One error timeout per hook, sourced from `hooksTimeout.<hook>.error`
  (default 30s; `false`/`Infinity` disables). The existing warning timeout is
  unchanged.
- On timeout fire:
  1. A timeout `AbortController` (linked to the request/navigation signal) is
     aborted.
  2. A timeout `Error` is created with a stable, testable message shape:
     `` The <hook>() hook defined by <file> timed out: it didn't finish after
     <duration> `` and is marked so logging and cache layers can recognize it
     (`err.isHookTimeout === true`, internal symbol).
  3. The error is logged immediately on the server (R4.1) and then routed
     through the normal error-page pipeline.
  4. The hook's later settlement (resolve or reject) is ignored; its timeout
     timer is cleared.

### 2.2 Signal linking

- Server: the timeout controller is linked to `pageContext.abortSignal`
  (the request signal). Abort of either aborts the hook-facing signal. A
  client disconnect alone (no timeout) still rejects signal-aware `fetch`es
  and stays silent per R4.2.
- Client: the timeout controller is linked to the navigation's
  `abortController.signal`; navigation away and timeout both abort the same
  hook-facing signal, so the `.pageContext.json` fetch is covered in both
  cases.
- The hook-facing signal is exposed through a per-execution proxy over the
  public pageContext rather than by mutating it. `execHookList()` runs hooks
  concurrently, so a shared mutable `abortSignal` would let one hook's
  timeout/restore corrupt another; the proxy keeps each execution isolated.
- On the client, a fetch watchdog (`fetchWithTimeout`) additionally bounds the
  `.pageContext.json` request itself for the case where there is no
  client-side `data()` hook (server-only data). It reuses the same `data`
  error timeout and is skipped for prefetch.

### 2.3 User-visible outcome

- SSR direct load: error page HTML with a 5xx status (500 unless the user
  used `throw render(statusCode)`), never a hang past the error timeout,
  never a 2xx status for a timed-out render.
- Client navigation: the error page replaces the pending navigation; the old
  page is not stuck under an eternal spinner. If no error page is defined the
  existing generic fallback applies.

### 2.4 Cache contract

- `resolveHeadersResponseFinal` already forces
  `Cache-Control: no-store, max-age=0` for `statusCode >= 500`. The contract
  is: a timed-out render always reaches that branch with a 5xx status, and a
  test pins that no configured `cacheControl` can appear on a timeout
  response. No new cache header mechanism is introduced.

## 3. Test matrix (each test must earn its place on a non-trivial path)

| ID    | Path   | Assertion |
|-------|--------|-----------|
| T1.1  | unit   | Timeout fires after configured ms; resolving hook before timeout returns normally; timers are cleared |
| T1.2  | unit   | Timeout fires the hook-facing abort signal and is linked to the outer request/navigation signal |
| T1.3  | unit   | Late resolve/reject after timeout does not change the outcome or create a second rejection |
| T2.1  | unit   | Timeout error carries the internal marker and stable message; it is not treated as a user-abort |
| T3.1  | unit   | `getCacheControl`/header resolution: 5xx timeout response forces `no-store` even with a page `cacheControl`; 2xx keeps configured value |
| T4.1  | e2e    | SSR: a hanging `data()` resolves to the error page within the (shortened test) timeout with 5xx and `no-store` |
| T4.2  | e2e    | SSR timeout produces exactly one server timeout log line; disconnect-without-timeout stays silent |
| T5.1  | e2e    | Client navigation to a hanging page ends at the error page instead of spinning forever; the `.pageContext.json` request is aborted |
| T5.2  | e2e    | Error page reuses server-provided pageContext; server-side error-page hooks run once for one timeout |

## 4. Non-goals

- No automatic retries: a retry storm against a failing API makes the
  incident worse. Retry remains an explicit user/`navigate()` decision.
- No new user-facing config: the existing `hooksTimeout` setting is the single
  knob. No new cache directive.
- No forced termination of non-cooperative hooks: JS cannot cancel an async
  function that ignores its signal. The contract is signal propagation +
  outcome detachment, not thread cancellation.
- No change to warning-timeout semantics or defaults.
