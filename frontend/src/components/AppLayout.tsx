import { Outlet } from 'react-router'

import { Sidebar } from './Sidebar'

export function AppLayout() {
  return (
    <div className="shell">
      <Sidebar />
      <Outlet />
    </div>
  )
}
