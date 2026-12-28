import { useCallback, useEffect, useState } from 'react'
import { Outlet } from 'react-router'

import { useAutoSync } from '../api/sources'
import { useAuth } from '../auth/useAuth'
import { FocusProvider } from '../features/focus/FocusProvider'
import { MiniTimer } from '../features/focus/MiniTimer'
import { ReminderAlerts } from '../features/reminders/ReminderAlerts'
import { ReminderPanel } from '../features/reminders/ReminderPanel'
import { useReminders } from '../features/reminders/useReminders'
import { SearchPalette } from '../features/search/SearchPalette'
import { TabBar, TopBar } from './MobileNav'
import { Sidebar } from './Sidebar'

export function AppLayout() {
  const [searching, setSearching] = useState(false)
  const [showReminders, setShowReminders] = useState(false)
  const reminders = useReminders()
  useAutoSync()
  const uid = useAuth().session?.user.id ?? ''
  const close = useCallback(() => setSearching(false), [])
  const closeReminders = useCallback(() => setShowReminders(false), [])

  // ⌘K öffnet und schließt die Suche – außer ein anderer Dialog ist offen, dort könnte Ungespeichertes stehen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      if (!document.querySelector('dialog[open]:not(.palette)')) setSearching((s) => !s)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const search = () => setSearching(true)
  const bell = { unread: reminders.unread, onReminders: () => setShowReminders(true) }
  return (
    <FocusProvider key={uid} uid={uid}>
      <div className="shell">
        <Sidebar onSearch={search} {...bell} />
        <TopBar onSearch={search} {...bell} />
        <Outlet />
        <MiniTimer className="phone" />
        <TabBar />
        {searching && <SearchPalette onClose={close} />}
        {showReminders && <ReminderPanel state={reminders} onClose={closeReminders} />}
        <ReminderAlerts key={uid} uid={uid} due={reminders.due} seenAt={reminders.seenAt} />
      </div>
    </FocusProvider>
  )
}
