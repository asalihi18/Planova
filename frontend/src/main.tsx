import '@fontsource-variable/inter-tight'
import '@fontsource/playfair-display/600.css'
import '@fontsource/playfair-display/700.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/layout.css'
import './styles/tasks.css'
import './styles/auth.css'
import './styles/learn.css'
import './styles/today.css'
import './styles/calendar.css'
import './styles/habits.css'
import './styles/notes.css'
import './styles/search.css'
import './styles/focus.css'
import './styles/settings.css'
import './styles/reminders.css'
import './styles/sources.css'
import './styles/mobile.css'

import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'

import { ApiError } from './api/client'
import { REMINDERS_KEY } from './api/reminders'
import { AuthProvider } from './auth/AuthProvider'
import { GuestOnly, RequireAuth } from './auth/RequireAuth'
import { AppLayout } from './components/AppLayout'
import { SetupHint } from './components/SetupHint'
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage'
import { LoginPage } from './features/auth/LoginPage'
import { NewPasswordPage } from './features/auth/NewPasswordPage'
import { PrivacyPage } from './features/auth/PrivacyPage'
import { RegisterPage } from './features/auth/RegisterPage'
import { CalendarPage } from './features/calendar/CalendarPage'
import { FocusPage } from './features/focus/FocusPage'
import { HabitsPage } from './features/habits/HabitsPage'
import { CourseDetailPage } from './features/learn/CourseDetailPage'
import { LearnPage } from './features/learn/LearnPage'
import { NotesRoute } from './features/notes/NotesRoute'
import { SettingsPage } from './features/settings/SettingsPage'
import { TasksPage } from './features/tasks/TasksPage'
import { TodayPage } from './features/today/TodayPage'
import { supabaseConfigured } from './lib/supabase'

const queryClient = new QueryClient({
  // Erinnerungen hängen an fast allem (Aufgaben, Termine, Routinen, Einstellungen): nach jeder Änderung neu laden
  mutationCache: new MutationCache({
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: REMINDERS_KEY }),
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // 4xx-Fehler nicht wiederholen, Netzwerkfehler zweimal
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
})

const router = createBrowserRouter([
  { path: 'anmelden', element: <GuestOnly><LoginPage /></GuestOnly> },
  { path: 'registrieren', element: <GuestOnly><RegisterPage /></GuestOnly> },
  { path: 'passwort-vergessen', element: <GuestOnly><ForgotPasswordPage /></GuestOnly> },
  { path: 'passwort-neu', element: <NewPasswordPage /> },
  { path: 'datenschutz', element: <PrivacyPage /> },
  {
    element: <RequireAuth><AppLayout /></RequireAuth>,
    children: [
      { index: true, element: <Navigate to="/heute" replace /> },
      { path: 'aufgaben', element: <TasksPage /> },
      { path: 'einstellungen', element: <SettingsPage /> },
      { path: 'fokus', element: <FocusPage /> },
      { path: 'heute', element: <TodayPage /> },
      { path: 'kalender', element: <CalendarPage /> },
      { path: 'lernen', element: <LearnPage /> },
      { path: 'lernen/:id', element: <CourseDetailPage /> },
      { path: 'notizen/:id?', element: <NotesRoute /> },
      { path: 'routinen', element: <HabitsPage /> },
      { path: '*', element: <Navigate to="/heute" replace /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {supabaseConfigured ? (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    ) : (
      <SetupHint />
    )}
  </StrictMode>,
)
