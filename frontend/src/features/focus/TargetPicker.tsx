import { useCourse, useCourses } from '../../api/courses'
import { Icon } from '../../components/Icon'
import { courseColor } from '../../lib/labels'
import { NO_TARGET, type Target } from './timer'

/** Kurs und Thema wählen; Aufgabe oder Lernblock kommen von „Fokus starten“ und lassen sich lösen. */
export function TargetPicker({ target, onChange }: { target: Target; onChange: (t: Target) => void }) {
  const { data: courses = [] } = useCourses()
  const course = useCourse(target.courseId ?? undefined)
  const known = courses.find((c) => c.id === target.courseId) ?? course.data
  const topics = course.data?.topics ?? []
  const linked = target.taskId ? 'Aufgabe' : target.blockId ? 'Lernblock' : null

  return (
    <div className="focus-target">
      {linked && (
        <span className="focus-linked">
          <span className="meta">{linked}</span><b>{target.title}</b>
          <button onClick={() => onChange({ ...NO_TARGET, courseId: target.courseId })} aria-label={`${linked} lösen`} title="Lösen"><Icon name="x" size={15} /></button>
        </span>
      )}
      <div className="picks">
        <label className="chip select-chip">
          <i className="dot" style={{ background: known ? courseColor(known.color) : 'var(--track)' }} />
          <span className="sr-only">Kurs</span>
          <select value={target.courseId ?? ''} onChange={(e) => onChange({ ...NO_TARGET, courseId: e.target.value || null })}>
            <option value="">Ohne Kurs</option>
            {known && !courses.some((c) => c.id === known.id) && <option value={known.id}>{known.short_name || known.name}</option>}
            {courses.map((c) => <option key={c.id} value={c.id}>{c.short_name || c.name}</option>)}
          </select>
          <Icon name="chev-d" />
        </label>
        {!linked && topics.length > 0 && (
          <label className="chip select-chip">
            <span className="sr-only">Thema</span>
            <select value={target.topicId ?? ''} onChange={(e) => {
              const topic = topics.find((t) => t.id === e.target.value)
              onChange({ ...NO_TARGET, courseId: target.courseId, topicId: topic?.id ?? null, title: topic?.title ?? null })
            }}>
              <option value="">Thema wählen</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <Icon name="chev-d" />
          </label>
        )}
      </div>
    </div>
  )
}
