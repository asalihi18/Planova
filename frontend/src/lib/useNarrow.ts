import { useSyncExternalStore } from 'react'

/** Handy im Hochformat: gleiche Grenze wie bei den Blatt-Dialogen in mobile.css */
const media = window.matchMedia('(max-width: 640px)')

function subscribe(notify: () => void) {
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

export const useNarrow = () => useSyncExternalStore(subscribe, () => media.matches)
