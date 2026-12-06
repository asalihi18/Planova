import { type InputHTMLAttributes, useState } from 'react'

import { Icon } from '../../components/Icon'
import { passwordStrength } from './messages'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  meter?: boolean
}

export function PasswordInput({ meter, value, ...rest }: Props) {
  const [visible, setVisible] = useState(false)
  const strength = meter ? passwordStrength(String(value ?? '')) : 0
  return (
    <>
      <div className="box">
        <input type={visible ? 'text' : 'password'} value={value} {...rest} />
        <button
          type="button"
          className="eye"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Passwort verbergen' : 'Passwort anzeigen'}
          aria-pressed={visible}
        >
          <Icon name={visible ? 'eye-off' : 'eye'} />
        </button>
      </div>
      {meter && (
        <div className="meter" aria-hidden="true">
          {[1, 2, 3, 4].map((i) => <i key={i} className={i <= strength ? 'on' : undefined} />)}
        </div>
      )}
    </>
  )
}
