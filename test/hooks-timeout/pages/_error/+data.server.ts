export { data }

// Counts how many times the error page's server-side data hook runs for a process.
// A single timeout must run it exactly once (R5.1/R5.2).
const g = globalThis as typeof globalThis & { __errorPageDataRuns?: number }
g.__errorPageDataRuns ??= 0

function data() {
  g.__errorPageDataRuns! += 1
  return { runs: g.__errorPageDataRuns }
}
