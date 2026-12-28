/** Felder des Profils: wie sie im Formular stehen und wie sie gespeichert werden */
import type { Profile } from '../../api/types'

export interface ProfileField {
  key: 'display_name' | 'study_program' | 'semester_no' | 'ects_goal' | 'target_grade' | 'weekly_study_goal_minutes'
  label: string
  unit?: string
  placeholder?: string
  inputMode?: 'numeric' | 'decimal'
  maxLength: number
  autoComplete?: string
  show: (p: Profile) => string
  /** Wert zum Speichern oder eine Fehlermeldung */
  parse: (text: string) => { value: string | number | null } | { error: string }
}

const local = (n: number, digits = 0) => n.toLocaleString('de-AT', { minimumFractionDigits: digits, maximumFractionDigits: 1, useGrouping: false })

/** „1,7“ → 1.7; höchstens eine Nachkommastelle */
function number(text: string, min: number, max: number, decimal = false): { value: number } | { error: string } {
  const ok = (decimal ? /^\d+([.,]\d)?$/ : /^\d+$/).test(text)
  const value = Number(text.replace(',', '.'))
  return ok && value >= min && value <= max ? { value } : { error: `${local(min)} bis ${local(max)}${decimal ? ', höchstens eine Nachkommastelle' : ''}` }
}

const optional = (parse: ProfileField['parse']): ProfileField['parse'] => (text) => (text ? parse(text) : { value: null })

export const PERSON: ProfileField[] = [
  {
    key: 'display_name', label: 'Name', maxLength: 80, autoComplete: 'given-name',
    show: (p) => p.display_name ?? '',
    parse: (t) => (t ? { value: t } : { error: 'Wie dürfen wir dich nennen?' }),
  },
  {
    key: 'study_program', label: 'Studiengang', maxLength: 120, placeholder: 'z. B. Informatik', autoComplete: 'off',
    show: (p) => p.study_program ?? '',
    parse: (t) => ({ value: t || null }),
  },
  {
    key: 'semester_no', label: 'Semester', maxLength: 2, placeholder: 'z. B. 3', inputMode: 'numeric',
    show: (p) => (p.semester_no ? String(p.semester_no) : ''),
    parse: optional((t) => number(t, 1, 40)),
  },
]

export const GOALS: ProfileField[] = [
  {
    key: 'weekly_study_goal_minutes', label: 'Lernzeit pro Woche', unit: 'Stunden', maxLength: 5, inputMode: 'decimal',
    show: (p) => local(p.weekly_study_goal_minutes / 60),
    parse: (t) => {
      const h = number(t, 1, 100, true)
      return 'error' in h ? h : { value: Math.round(h.value * 60) }
    },
  },
  {
    key: 'ects_goal', label: 'Umfang des Studiums', unit: 'ECTS', maxLength: 3, inputMode: 'numeric',
    show: (p) => String(p.ects_goal),
    parse: (t) => number(t, 1, 600),
  },
  {
    key: 'target_grade', label: 'Ziel-Schnitt', maxLength: 3, placeholder: 'z. B. 2,0', inputMode: 'decimal',
    show: (p) => (p.target_grade ? local(p.target_grade, 1) : ''),
    parse: optional((t) => number(t, 1, 5, true)),
  },
]
