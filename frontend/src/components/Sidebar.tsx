import { NavLink } from 'react-router'

import { useCourses } from '../api/courses'
import { useHabits } from '../api/habits'
import { useMe, useTaskCounts } from '../api/queries'
import { useAuth } from '../auth/useAuth'
import { courseColor } from '../lib/labels'
import { useTheme } from '../lib/theme'
import { Icon, Star } from './Icon'
import { NAV } from './nav'

export function Sidebar({ onSearch }: { onSearch: () => void }) {
  const { data: counts } = useTaskCounts()
  const { data: courses } = useCourses()
  const { data: me } = useMe()
  const { data: habits } = useHabits()
  const habitsOpen = habits?.habits.filter((h) => h.due_today && !h.done_today).length ?? 0
  const { session, signOut } = useAuth()
  const { dark, toggle } = useTheme()

  const name = me?.display_name || session?.user.email?.split('@')[0] || ' '
  const sub = [me?.study_program, me?.semester_no ? `${me.semester_no}. Semester` : null].filter(Boolean).join(' · ')

  return (
    <aside className="side">
      <div className="brand">
        <Star />
        <b>PLANOVA</b>
      </div>

      <button className="side-search" onClick={onSearch} aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K">
        <Icon name="search" size={16} />Suchen<kbd className="kbd">⌘K</kbd>
      </button>

      <nav className="nav" aria-label="Hauptnavigation">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? 'on' : undefined)}>
            <Icon name={item.icon} />
            {item.label}
            {item.to === '/aufgaben' && !!counts?.today && (
              <span className="n" aria-label={`${counts.today} heute fällig`}>{counts.today}</span>
            )}
            {item.to === '/routinen' && habitsOpen > 0 && (
              <span className="n" aria-label={`${habitsOpen} heute offen`}>{habitsOpen}</span>
            )}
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
        <button className="mode" role="switch" aria-checked={dark} onClick={toggle}>
          <span><Icon name="moon" size={17} />Dunkelmodus</span>
          <i className="switch" />
        </button>
        <div className="me">
          <div className="avatar">{name.charAt(0).toUpperCase()}</div>
          <div className="who">
            <b>{name}</b>
            <span>{sub || session?.user.email}</span>
          </div>
          <button className="logout" onClick={signOut} aria-label="Abmelden" title="Abmelden">
            <Icon name="logout" size={18} />
          </button>
        </div>
      </div>
    </aside>
  )
}
