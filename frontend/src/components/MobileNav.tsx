import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router'

import { useTheme } from '../lib/theme'
import { BellButton } from './BellButton'
import { Icon, Star } from './Icon'
import { NAV, SETTINGS } from './nav'
import { useAccount, useBadges } from './useShell'

/** Fünf Tabs haben Platz; Notizen stehen oben in der Leiste und im Menü. */
const TABS = NAV.filter((n) => n.to !== '/notizen')

/** Handy: Leiste oben mit Notizen, Erinnerungen, Suche und Profil */
export function TopBar({ onSearch, unread, onReminders }: { onSearch: () => void; unread: number; onReminders: () => void }) {
  const [menu, setMenu] = useState(false)
  const { initial } = useAccount()
  return (
    <header className="topbar">
      <Link className="brand" to="/heute" aria-label="Planova, zur Startseite"><Star /><b>PLANOVA</b></Link>
      <NavLink to="/notizen" className={({ isActive }) => `icon-btn${isActive ? ' on' : ''}`} aria-label="Notizen"><Icon name="notes" /></NavLink>
      <BellButton unread={unread} onClick={onReminders} />
      <button className="icon-btn" onClick={onSearch} aria-label="Suchen" aria-haspopup="dialog"><Icon name="search" /></button>
      <button className="avatar" onClick={() => setMenu(true)} aria-label="Menü" aria-haspopup="dialog">{initial}</button>
      {menu && <Menu onClose={() => setMenu(false)} />}
    </header>
  )
}

/** Handy: Tab-Leiste unten */
export function TabBar() {
  const badges = useBadges()
  return (
    <nav className="tabbar" aria-label="Hauptnavigation">
      {TABS.map(({ to, label, icon }) => {
        const badge = badges[to]
        return (
          <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'on' : undefined)}
            // Noch einmal auf den aktiven Tab: nach oben
            onClick={() => document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' })}>
            <span className="ic">
              <Icon name={icon} />
              {!!badge?.n && <span className="n" aria-hidden="true">{badge.n > 99 ? '99+' : badge.n}</span>}
            </span>
            {label}
            {!!badge?.n && <span className="sr-only">, {badge.label}</span>}
          </NavLink>
        )
      })}
    </nav>
  )
}

function Menu({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { name, initial, sub, signOut } = useAccount()
  const { dark, toggle } = useTheme()

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog ref={ref} className="modal m-menu" aria-label="Menü" onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mh">
        <div className="me"><div className="avatar">{initial}</div><div className="who"><b>{name}</b><span>{sub}</span></div></div>
        <button className="icon-btn sm" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
      </div>
      <div className="m-rows">
        <Link to="/notizen" onClick={onClose}><Icon name="notes" />Notizen<Icon name="chev-r" /></Link>
        <Link to={SETTINGS.to} onClick={onClose}><Icon name={SETTINGS.icon} />{SETTINGS.label}<Icon name="chev-r" /></Link>
        <button className="mode" role="switch" aria-checked={dark} onClick={toggle}>
          <Icon name="moon" />Dunkelmodus<i className="switch" />
        </button>
        <button onClick={signOut}><Icon name="logout" />Abmelden</button>
      </div>
    </dialog>
  )
}
