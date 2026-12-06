import { useCallback, useEffect, useState } from 'react'

type Theme = 'light' | 'dark' | 'auto'
const KEY = 'planova-theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

function resolve(theme: Theme): boolean {
  return theme === 'dark' || (theme === 'auto' && media().matches)
}

/** Dunkelmodus: folgt dem System, bis man ihn selbst umschaltet. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) as Theme) || 'auto')
  const [dark, setDark] = useState(() => resolve(theme))

  useEffect(() => {
    const apply = () => {
      const isDark = resolve(theme)
      setDark(isDark)
      document.documentElement.classList.toggle('theme-dark', isDark)
    }
    apply()
    const mq = media()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])

  const toggle = useCallback(() => {
    const next: Theme = dark ? 'light' : 'dark'
    localStorage.setItem(KEY, next)
    setTheme(next)
  }, [dark])

  return { dark, toggle }
}
