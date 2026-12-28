/** Pro Gerät und Konto: was schon gemeldet wurde und ob Benachrichtigungen des Systems erwünscht sind */
const announcedKey = (uid: string) => `planova-reminders:${uid}:announced`
const notifyKey = (uid: string) => `planova-reminders:${uid}:notify`

/** true, wenn dieser Tab melden soll; andere Tabs derselben App bekommen danach false. */
export function claim(uid: string, key: string): boolean {
  let done: string[] = []
  try {
    done = JSON.parse(localStorage.getItem(announcedKey(uid)) ?? '[]') as string[]
  } catch {
    /* unlesbar: neu anfangen */
  }
  if (done.includes(key)) return false
  localStorage.setItem(announcedKey(uid), JSON.stringify([...done, key].slice(-100)))
  return true
}

export const wantsNotifications = (uid: string) => localStorage.getItem(notifyKey(uid)) === '1'

export function setNotifications(uid: string, on: boolean) {
  if (on) localStorage.setItem(notifyKey(uid), '1')
  else localStorage.removeItem(notifyKey(uid))
}

export function forgetReminders(uid: string) {
  localStorage.removeItem(announcedKey(uid))
  localStorage.removeItem(notifyKey(uid))
}
