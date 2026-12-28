import { Link, useLocation } from 'react-router'

import { useCourses } from '../../api/courses'
import { Icon } from '../../components/Icon'
import { phaseLine } from './format'
import { clock } from './timer'
import { useFocus, useRemaining } from './useFocus'

/** Läuft ein Timer, ist er auf jeder Seite zu sehen: in der Seitenleiste bzw. am Handy über den Tabs. */
export function MiniTimer({ className }: { className: string }) {
  const { timer, pause, resume } = useFocus()
  const { data: courses } = useCourses('all')
  const left = useRemaining(timer)
  const { pathname } = useLocation()
  if (!timer || pathname === '/fokus') return null
  const course = courses?.find((c) => c.id === timer.target.courseId)
  const running = timer.since !== null
  return (
    <div className={`mini-timer ${className}`} role="group" aria-label="Fokus-Timer">
      <Link to="/fokus" aria-label={`Timer öffnen, noch ${clock(left)}`}>
        <span className="num">{clock(left)}</span>
        <span className="t"><b>{timer.target.title ?? course?.short_name ?? course?.name ?? 'Lernen'}</b><span>{phaseLine(timer)}</span></span>
      </Link>
      <button onClick={running ? pause : resume} aria-label={running ? 'Anhalten' : 'Weiter'}><Icon name={running ? 'pause' : 'play'} /></button>
    </div>
  )
}
