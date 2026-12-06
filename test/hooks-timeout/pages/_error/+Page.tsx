export default Page

import React from 'react'
import { usePageContext } from '../../renderer/usePageContext'

function Page() {
  const pageContext = usePageContext()
  return (
    <div>
      <h1>Error page</h1>
      <p id="is404">{String(pageContext.is404)}</p>
      <p id="error-data">{JSON.stringify(pageContext.data)}</p>
    </div>
  )
}
