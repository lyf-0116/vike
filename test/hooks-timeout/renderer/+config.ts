import type { Config } from 'vike/types'

export default {
  clientRouting: true,
  hydrationCanBeAborted: true,
  passToClient: ['someFakeData'],
  // Short watchdog so the e2e suite doesn't wait for the 30s default
  hooksTimeout: {
    data: {
      error: 500,
      warning: false,
    },
  },
  // Reproduces the 5-minute cache from the incident report
  cacheControl: 'public, max-age=300',
} satisfies Config
