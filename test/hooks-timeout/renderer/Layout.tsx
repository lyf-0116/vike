import React from 'react'
import { PageContextProvider } from './usePageContext'
import type { PageContext } from './types'

export { Layout }

function Layout({ children, pageContext }: { children: React.ReactNode; pageContext: PageContext }) {
  return (
    <React.StrictMode>
      <PageContextProvider pageContext={pageContext}>
        <div id="page-content">{children}</div>
      </PageContextProvider>
    </React.StrictMode>
  )
}
