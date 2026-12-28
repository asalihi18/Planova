import { Icon } from './Icon'

export function BellButton({ unread, onClick }: { unread: number; onClick: () => void }) {
  return (
    <button className="icon-btn bell" onClick={onClick} aria-haspopup="dialog" title="Erinnerungen"
      aria-label={unread ? `Erinnerungen, ${unread} neu` : 'Erinnerungen'}>
      <Icon name="bell" />
      {unread > 0 && <span className="n" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
    </button>
  )
}
