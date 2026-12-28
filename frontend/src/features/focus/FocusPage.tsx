import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { useSaveBlock } from '../../api/calendar'
import { useCourses } from '../../api/courses'
import { type StudyTime, useDeleteSession, useStudyTime } from '../../api/focus'
import { Icon } from '../../components/Icon'
import { fmtTime } from '../../lib/dates'
import { courseColor } from '../../lib/labels'
import { duration, hours, PHASE_LABEL } from './format'
import { SettingsDialog } from './SettingsDialog'
import { TargetPicker } from './TargetPicker'
import { clock, NO_TARGET, phaseLength, type Target } from './timer'
import { useFocus, useRemaining } from './useFocus'
import { StudyTimeCard } from './WeekBars'

const RADIUS = 118
const CIRCLE = 2 * Math.PI * RADIUS

export function FocusPage() {
  const { timer, settings, waiting, start, pause, resume, skip, reset, stop, retarget } = useFocus()
  const left = useRemaining(timer)
  const time = useStudyTime()
  const saveBlock = useSaveBlock()
  const navigate = useNavigate()
  const location = useLocation()
  const [draft, setDraft] = useState<Target>(NO_TARGET)
  const [setup, setSetup] = useState(false)

  const target = timer?.target ?? draft
  const running = !!timer && timer.since !== null
  const phase = timer?.phase ?? 'focus'
  const length = timer?.length ?? phaseLength('focus', settings)
  const shown = timer ? left : length
  const rounds = timer?.rounds ?? settings.rounds
  const round = timer?.round ?? 1
  const fresh = !timer || shown === length
  const main = () => (!timer ? start(draft) : running ? pause() : resume())
  const mainLabel = running ? 'Anhalten' : fresh ? `${PHASE_LABEL[phase]} starten` : 'Weiter'

  // Leertaste startet und hält an, außer ein Bedienelement hat den Fokus
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.repeat || (e.target as HTMLElement).closest('button, a, input, select, dialog')) return
      e.preventDefault()
      document.getElementById('focus-main')?.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <main className="main focus-page">
      <div className="top focus-top">
        <button className="icon-btn back" onClick={() => (location.key === 'default' ? navigate('/lernen') : navigate(-1))} aria-label="Schließen, der Timer läuft weiter"><Icon name="x" /></button>
        <div>
          <div className="eyebrow">Runde {round} von {rounds}</div>
          <h1>Fokus</h1>
        </div>
        <div className="r">
          <button className="icon-btn" onClick={() => setSetup(true)} aria-label="Timer einstellen" title="Timer einstellen"><Icon name="sliders" /></button>
        </div>
      </div>

      <div className="focus-cols">
        <section className={`card focus-stage ${phase}`} aria-label="Timer">
          <TargetPicker target={target} onChange={timer ? retarget : setDraft} />

          <div className="ring-wrap">
            <svg className="ring" viewBox="0 0 260 260" aria-hidden="true">
              <circle className="tr" cx="130" cy="130" r={RADIUS} />
              <circle className="fg" cx="130" cy="130" r={RADIUS} strokeDasharray={CIRCLE}
                strokeDashoffset={CIRCLE * (1 - shown / length)} transform="rotate(-90 130 130)" />
            </svg>
            <div className="ring-c" role="timer" aria-label={`${PHASE_LABEL[phase]}, noch ${clock(shown)}`}>
              <span className="eyebrow">{timer && !running && !fresh ? 'Angehalten' : PHASE_LABEL[phase]}</span>
              <span className="num">{clock(shown)}</span>
              <span className="meta">von {clock(length)}</span>
            </div>
          </div>

          <div className="pdots" aria-hidden="true">
            {Array.from({ length: rounds }, (_, i) => (
              <i key={i} className={i + 1 < round || (i + 1 === round && phase !== 'focus') ? 'on' : i + 1 === round && timer ? 'now' : undefined} />
            ))}
          </div>

          <div className="ctrl">
            <button className="icon-btn" onClick={reset} disabled={!timer || fresh} aria-label="Phase von vorn" title="Von vorn"><Icon name="reset" /></button>
            <button id="focus-main" className="big" onClick={main} aria-label={mainLabel} title={`${mainLabel} (Leertaste)`}><Icon name={running ? 'pause' : 'play'} /></button>
            <button className="icon-btn" onClick={skip} disabled={!timer} aria-label={phase === 'focus' ? 'Zur Pause springen' : 'Pause überspringen'} title="Überspringen"><Icon name="skip" /></button>
          </div>

          <div className="focus-end">
            {timer ? <button className="btn btn-ghost" onClick={stop}>Beenden</button> : (
              <span className="meta">{settings.focus} Min Fokus · {settings.short} Min Pause · {settings.rounds} {settings.rounds === 1 ? 'Runde' : 'Runden'}</span>
            )}
            {timer?.target.blockId && (
              <button className="btn btn-ghost" disabled={saveBlock.isPending}
                onClick={() => saveBlock.mutate(
                  { id: timer.target.blockId!, input: { status: 'done' } },
                  { onSuccess: () => retarget({ ...timer.target, blockId: null }) },
                )}>
                <Icon name="check" />Lernblock erledigt
              </button>
            )}
          </div>
          {saveBlock.isError && <p className="meta err-line" role="alert">{saveBlock.error.message}</p>}
        </section>

        <div className="focus-side">
          {waiting > 0 && (
            <div className="banner-note" role="status">
              <Icon name="wifi-off" /><span>Deine Lernzeit ist noch nicht gespeichert. Planova versucht es gleich wieder.</span>
            </div>
          )}
          {time.isError ? (
            <div className="banner-note" role="alert">
              <Icon name="wifi-off" /><span><b>Lernzeit konnte nicht geladen werden.</b> {time.error.message}.</span>
              <button className="btn btn-ghost" onClick={() => time.refetch()}>Erneut versuchen</button>
            </div>
          ) : time.data ? (
            <>
              <TodayTime data={time.data} />
              <StudyTimeCard data={time.data} />
              <CourseTimes data={time.data} />
            </>
          ) : (
            <div className="card pad" aria-busy="true"><span className="skeleton" style={{ display: 'block', height: 60 }} /></div>
          )}
        </div>
      </div>

      {setup && <SettingsDialog onClose={() => setSetup(false)} />}
    </main>
  )
}

function useCourseName() {
  const { data } = useCourses('all')
  return (id: string | null) => {
    const c = data?.find((x) => x.id === id)
    return { name: c ? c.short_name || c.name : 'Ohne Kurs', color: c ? courseColor(c.color) : 'var(--track)' }
  }
}

function TodayTime({ data }: { data: StudyTime }) {
  const remove = useDeleteSession()
  const nameOf = useCourseName()
  const [confirm, setConfirm] = useState<string | null>(null)
  return (
    <section className="card pad" aria-labelledby="today-time-h">
      <div className="card-h">
        <h2 className="h-card" id="today-time-h">Heute gelernt</h2>
        <span className="meta">
          <b className="num">{data.today_minutes < 60 ? data.today_minutes : hours(data.today_minutes)}</b> {data.today_minutes < 60 ? 'Min' : 'h'}
          {data.today_rounds > 0 && ` · ${data.today_rounds} ${data.today_rounds === 1 ? 'Runde' : 'Runden'} geschafft`}
        </span>
      </div>
      {data.sessions.length === 0 ? (
        <p className="meta focus-hint">Noch nichts. Sobald du eine Minute lernst, zählt die Zeit hier mit.</p>
      ) : (
        <ul className="sessions">
          {data.sessions.map((s) => {
            const c = nameOf(s.course_id)
            const from = new Date(s.started_at)
            const to = new Date(s.ended_at)
            const label = `${fmtTime(from)} – ${fmtTime(to)}`
            return (
              <li key={s.id}>
                <i className="dot" style={{ background: c.color }} />
                <span className="t"><b>{c.name}</b><span className="meta">{label}</span></span>
                <span className="meta tnum">{duration(Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000)))}</span>
                {confirm === s.id ? (
                  <button className="btn btn-danger sm" autoFocus disabled={remove.isPending} onBlur={() => setConfirm(null)} onClick={() => remove.mutate(s.id)}>Löschen?</button>
                ) : (
                  <button className="icon-btn sm danger" onClick={() => setConfirm(s.id)} aria-label={`${c.name}, ${label} löschen`} title="Löschen"><Icon name="trash" /></button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {remove.isError && <p className="meta err-line" role="alert">{remove.error.message}</p>}
    </section>
  )
}

function CourseTimes({ data }: { data: StudyTime }) {
  const nameOf = useCourseName()
  const list = data.courses.filter((c) => c.week_minutes > 0)
  if (list.length === 0) return null
  return (
    <section className="card pad" aria-labelledby="course-time-h">
      <div className="card-h"><h2 className="h-card" id="course-time-h">Diese Woche pro Kurs</h2></div>
      <ul className="course-times">
        {list.map((c) => {
          const { name, color } = nameOf(c.course_id)
          return (
            <li key={c.course_id ?? '-'}>
              <span className="t">{name}</span><span className="meta tnum">{duration(c.week_minutes)}</span>
              <div className="bar" aria-hidden="true"><i style={{ width: `${(100 * c.week_minutes) / list[0].week_minutes}%`, background: color }} /></div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
