import { type FormEvent, useState } from 'react'

import { ApiError } from '../../api/client'
import { useUpdateMe } from '../../api/queries'
import type { Profile, ProfileInput } from '../../api/types'
import { Icon } from '../../components/Icon'
import { Field } from '../auth/AuthLayout'
import type { ProfileField } from './fields'

/** Karte mit Profilfeldern; „Speichern“ erscheint, sobald etwas geändert ist. */
export function ProfileCard({ title, fields, profile, onSaved }: {
  title: string
  fields: ProfileField[]
  profile: Profile
  onSaved: () => void
}) {
  const save = useUpdateMe()
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const changed = fields.filter((f) => edits[f.key] !== undefined && edits[f.key].trim() !== f.show(profile))

  const reset = () => {
    setEdits({})
    setErrors({})
    save.reset()
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!changed.length || save.isPending) return
    const input: Record<string, string | number | null> = {}
    const wrong: Record<string, string> = {}
    for (const f of changed) {
      const result = f.parse(edits[f.key].trim())
      if ('error' in result) wrong[f.key] = result.error
      else input[f.key] = result.value
    }
    setErrors(wrong)
    const first = fields.find((f) => wrong[f.key])
    if (first) return document.getElementById(`set-${first.key}`)?.focus()
    save.mutate(input as ProfileInput, {
      onSuccess: () => {
        reset()
        onSaved()
      },
      onError: (err) => err instanceof ApiError && setErrors(err.fields),
    })
  }

  return (
    <form className="card pad set-form" onSubmit={submit} noValidate aria-label={title}>
      <h2 className="h-card">{title}</h2>
      {fields.map((f) => (
        <Field key={f.key} id={`set-${f.key}`} label={f.label} error={errors[f.key]}>
          <div className="box">
            <input id={`set-${f.key}`} inputMode={f.inputMode} maxLength={f.maxLength} autoComplete={f.autoComplete ?? 'off'}
              placeholder={f.placeholder} value={edits[f.key] ?? f.show(profile)} aria-invalid={!!errors[f.key]}
              aria-describedby={errors[f.key] ? `set-${f.key}-err` : undefined}
              onChange={(e) => {
                setEdits({ ...edits, [f.key]: e.target.value })
                setErrors({ ...errors, [f.key]: '' })
              }} />
            {f.unit && <span className="meta">{f.unit}</span>}
          </div>
        </Field>
      ))}
      {save.isError && !Object.values(errors).some(Boolean) && (
        <div className="banner-note" role="alert"><Icon name="alert" />{save.error.message}</div>
      )}
      {changed.length > 0 && (
        <div className="set-acts">
          <button type="button" className="btn btn-ghost" onClick={reset}>Verwerfen</button>
          <button className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Speichert …' : 'Speichern'}</button>
        </div>
      )}
    </form>
  )
}
