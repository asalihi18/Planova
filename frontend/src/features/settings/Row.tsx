import type { ReactNode } from 'react'

import { Icon, type IconName } from '../../components/Icon'

/** Karte mit Zeilen */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card pad set-rows" aria-label={title}>
      <h2 className="h-card">{title}</h2>
      {children}
    </section>
  )
}

export function Row({ icon, label, sub, children }: { icon: IconName; label: string; sub?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <Icon name={icon} />
      <div className="t"><b>{label}</b>{sub && <span className="meta">{sub}</span>}</div>
      <div className="acts">{children}</div>
    </div>
  )
}
