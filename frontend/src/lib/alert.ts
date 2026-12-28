/** Ton und Benachrichtigungen des Systems, für Fokus-Timer und Erinnerungen */
let audio: AudioContext | null = null

/** Browser erlauben Ton erst nach einem Klick, deshalb beim Starten vorbereiten. */
export function prepareSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    /* kein Ton verfügbar */
  }
}

/** Zwei weiche Töne, nach der Pause in umgekehrter Reihenfolge */
export function chime(up: boolean) {
  prepareSound()
  if (audio?.state !== 'running') return
  const notes = up ? [523.25, 783.99] : [783.99, 523.25]
  notes.forEach((freq, i) => {
    const at = audio!.currentTime + i * 0.28
    const osc = audio!.createOscillator()
    const gain = audio!.createGain()
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.22, at + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9)
    osc.connect(gain).connect(audio!.destination)
    osc.start(at)
    osc.stop(at + 1)
  })
}

export const canNotify = () => 'Notification' in window && window.isSecureContext

export async function askToNotify(): Promise<boolean> {
  if (!canNotify()) return false
  return (await Notification.requestPermission()) === 'granted'
}

/** Nur wenn die App gerade nicht zu sehen ist; sonst reicht der Hinweis in der App. */
export function notify(title: string, body: string, tag: string, onOpen?: () => void) {
  if (!canNotify() || Notification.permission !== 'granted' || !document.hidden) return
  try {
    const n = new Notification(title, { body, tag: `planova-${tag}` })
    n.onclick = () => {
      window.focus()
      n.close()
      onOpen?.()
    }
  } catch {
    /* Android erlaubt das nur installierten Apps */
  }
}
