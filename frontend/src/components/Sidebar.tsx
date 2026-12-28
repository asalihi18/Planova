import { NavLink } from 'react-router'

import { useCourses } from '../api/courses'
import { MiniTimer } from '../features/focus/MiniTimer'
import { courseColor } from '../lib/labels'
import { useTheme } from '../lib/theme'
import { BellButton } from './BellButton'
import { Icon, Star } from './Icon'
import { NAV, SETTINGS } from './nav'
import { useAccount, useBadges } from './useShell'

export function Sidebar({ onSearch, unread, onReminders }: { onSearch: () => void; unread: number; onReminders: () => void }) {
  const { data: courses } = useCourses()
  const badges = useBadges()
  const { name, initial, sub, signOut } = useAccount()
  const { dark, toggle } = useTheme()

  return (
    <aside className="side">
      <div className="brand">
        <Star />
        <b>PLANOVA</b>
        <BellButton unread={unread} onClick={onReminders} />
      </div>

      <button className="side-search" onClick={onSearch} aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K">
        <Icon name="search" size={16} />Suchen<kbd className="kbd">⌘K</kbd>
      </button>

      <nav className="nav" aria-label="Hauptnavigation">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? 'on' : undefined)}>
            <Icon name={item.icon} />
            {item.label}
            {!!badges[item.to]?.n && <span className="n" aria-label={badges[item.to].label}>{badges[item.to].n}</span>}
          </NavLink>
        ))}
      </nav>

      {!!courses?.length && (
        <>
          <div className="nav-label">Kurse{courses[0].semester ? ` · ${courses[0].semester}` : ''}</div>
          <div className="course-links">
            {courses.map((c) => (
              <NavLink
                key={c.id}
                to={`/lernen/${c.id}`}
                className={({ isActive }) => `course-link${isActive ? ' on' : ''}`}
              >
                <i className="dot" style={{ background: courseColor(c.color) }} />
                <span>{c.name}</span>
              </NavLink>
            ))}
          </div>
        </>
      )}

      <div className="side-foot">
        <MiniTimer className="desk" />
        <button className="mode" role="switch" aria-checked={dark} onClick={toggle}>
          <span><Icon name="moon" size={17} />Dunkelmodus</span>
          <i className="switch" />
        </button>
        <div className="me">
          <NavLink to={SETTINGS.to} title="Profil und Einstellungen">
            <div className="avatar">{initial}</div>
            <div className="who">
              <b>{name}</b>
              <span>{sub}</span>
            </div>
          </NavLink>
          <button className="logout" onClick={signOut} aria-label="Abmelden" title="Abmelden">
            <Icon name="logout" size={18} />
          </button>
        </div>
      </div>
    </aside>
  )
}
