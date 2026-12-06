import express from 'express'
import { renderPage } from 'vike/server'
import { root } from './root.js'
const isProduction = process.env.NODE_ENV === 'production'

startServer()

async function startServer() {
  const app = express()

  if (isProduction) {
    app.use(express.static(`${root}/dist/client`))
  } else {
    const { createDevMiddleware } = await import('vike/server')
    const { devMiddleware } = await createDevMiddleware({ root })
    app.use(devMiddleware)
  }

  // Test instrumentation: how many times the error page's server-side data hook ran
  app.get('/__debug/error-page-runs', (_req, res) => {
    const runs = globalThis.__errorPageDataRuns ?? 0
    res.json({ runs })
  })

  app.get('/{*vikeCatchAll}', async (req, res) => {
    const pageContextInit = {
      urlOriginal: req.url,
      // Force a pageContext.json request on client navigation (server-only data hook)
      someFakeData: 1234,
    }
    const pageContext = await renderPage(pageContextInit)

    const { httpResponse } = pageContext
    httpResponse.headers.forEach(([name, value]) => res.setHeader(name, value))
    res.status(httpResponse.statusCode)
    res.send(httpResponse.body)
  })

  const port = 3000
  app.listen(port)
  console.log(`Server running at http://localhost:${port}`)
}
