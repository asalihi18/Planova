import { Icon, type IconName } from './Icon'

/** Platzhalter für Bereiche, die noch gebaut werden. */
export function ComingSoon({ title, icon }: { title: string; icon: IconName }) {
  return (
    <main className="main">
      <div className="top"><div><div className="eyebrow">Planova</div><h1>{title}</h1></div></div>
      <div className="card empty">
        <div className="ill"><Icon name={icon} /></div>
        <h3>Kommt bald</h3>
        <p>Dieser Bereich wird als Nächstes gebaut. Die Aufgaben funktionieren schon.</p>
      </div>
    </main>
  )
}
