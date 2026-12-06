export default Page

import React from 'react'
import { usePageContext } from '../../renderer/usePageContext'

function Page() {
  const { data } = usePageContext()
  return (
    <>
      <h1>Activity</h1>
      <p id="data">{JSON.stringify(data)}</p>
    </>
  )
}
