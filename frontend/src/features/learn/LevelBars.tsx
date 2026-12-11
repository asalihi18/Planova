import type { Level } from '../../api/types'
import { LEVEL_LABEL } from './format'

interface Props {
  level: Level
  title: string
  onChange?: (level: Level) => void
  disabled?: boolean
}

/**
 * Lernstand als drei Balken: gelesen · verstanden · wiederholt.
 * Klick auf einen Balken setzt die Stufe; Klick auf die aktuelle Stufe nimmt sie zurück.
 */
export function LevelBars({ level, title, onChange, disabled }: Props) {
  if (!onChange) {
    return (
      <span className="lv" role="img" aria-label={`Lernstand: ${LEVEL_LABEL[level]}`}>
        {[1, 2, 3].map((i) => <i key={i} className={i <= level ? 'on' : undefined} />)}
      </span>
    )
  }
  return (
    <span className="lv" role="group" aria-label={`Lernstand von „${title}“`}>
      {([1, 2, 3] as const).map((i) => (
        <button
          key={i}
          type="button"
          className={i <= level ? 'on' : undefined}
          aria-pressed={i <= level}
          disabled={disabled}
          title={i === level ? `Zurück auf „${LEVEL_LABEL[(i - 1) as Level]}“` : `Auf „${LEVEL_LABEL[i]}“ setzen`}
          aria-label={LEVEL_LABEL[i]}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onChange(i === level ? ((i - 1) as Level) : i)
          }}
        />
      ))}
    </span>
  )
}
