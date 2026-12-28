# Planova · Frontend

React 19, TypeScript und Vite; Daten über TanStack Query vom FastAPI-Backend.

## Starten

```bash
cd frontend
npm install                  # nur beim ersten Mal
cp .env.example .env.local   # nur beim ersten Mal, dann Publishable Key eintragen
npm run dev
```

→ http://localhost:5173 (das Backend muss auf Port 8000 laufen, siehe `backend/README.md`).
Vite leitet alle Anfragen an `/api/…` an das Backend weiter, deshalb gibt es keine CORS-Probleme.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver mit Live-Neuladen |
| `npm run dev -- --host` | Wie oben, aber auch für das Handy im selben WLAN erreichbar |
| `npm run build` | Typprüfung und fertige Dateien in `dist/` |
| `npm run lint` | Code-Prüfung (oxlint) |

## Am Handy ansehen

Am einfachsten im Browser am Computer: Fenster schmal ziehen oder die Geräte-Ansicht der Entwicklertools nutzen.
Auf dem echten Handy: `npm run dev -- --host` starten und am Handy die angezeigte „Network“-Adresse öffnen
(gleiches WLAN, nur in einem vertrauten Netz). Dort mit E-Mail und Passwort anmelden; Links aus E-Mails führen
weiterhin zu `localhost` und funktionieren am Handy nicht.

## Aufbau

```
src/
  main.tsx              Router, Query-Client, Schriften und Styles
  styles/               tokens.css (Farben aus dem Design, hell/dunkel), base.css, layout.css, je Bereich eine Datei, mobile.css (Handy, wird zuletzt geladen)
  api/                  client.ts (fetch + Fehler), types.ts, queries.ts (Aufgaben, Profil), courses.ts (Kurse, Themen), calendar.ts, habits.ts, notes.ts (mit automatischem Speichern), search.ts, focus.ts, reminders.ts, sources.ts (importierte Kalender)
  auth/                 Sitzung (AuthProvider, useAuth) und Schutz der Seiten
  components/           Seitenleiste, Handy-Navigation (Leiste oben, Tabs unten, Menü), Icons, Platzhalter
  features/auth/        Anmelden, Registrieren, Passwort vergessen/neu, Datenschutz
  features/tasks/       Aufgaben-Seite: Tabelle, Board, Detail-Panel, Dialog, Gruppierung
  features/learn/       Lernen: Übersicht, Kursdetail mit Themen, Kurs-Dialog, Lernstand-Balken
  features/today/       Heute (Startseite): Kennzahlen, Zeitleiste „Dein Tag“, Liste zum Abhaken, Routinen, Wochenbilanz
  features/calendar/    Kalender: Woche/Tag/Monat, Mini-Monat, Ebenen, Dialog für Termine und Lernblöcke, importierte Kalender
  features/habits/      Routinen: Streak, 26-Wochen-Übersicht, Wochentabelle, Dialog, Karte für „Heute“
  features/notes/       Notizen: Liste, Editor (Tiptap, gespeichert als Markdown), Bilder (vor dem Hochladen verkleinert), Tags, Verknüpfungen
  features/focus/       Fokus-Timer: timer.ts (Regeln), FocusProvider (läuft in der ganzen App), Seite, kleine Anzeige, Lernzeit
  features/search/      Suchfenster (⌘K) über alle Bereiche
  features/reminders/   Erinnerungen: Glocke mit Liste, Hinweise beim Fälligwerden
  features/settings/    Einstellungen: Profil und Ziele, Design, Zeitzone, Erinnerungen, Konto, Export
  lib/                  Datumsformate, Beschriftungen, Dunkelmodus
```

## Anmeldung

Über Supabase Auth (`@supabase/supabase-js`): E-Mail und Passwort, Anmelde-Link per E-Mail,
Passwort zurücksetzen. Die Sitzung bleibt im Browser gespeichert und wird automatisch erneuert;
jede API-Anfrage schickt das Token mit (`src/api/client.ts`). Ohne Anmeldung leitet die App zu `/anmelden`.

Einmalig im Supabase-Dashboard → **Authentication → URL Configuration**:
- **Site URL:** `http://localhost:5173`
- **Redirect URLs:** `http://localhost:5173/**`

Sonst führen die Links aus Bestätigungs- und Passwort-Mails ins Leere.

## Bedienung

- **N** legt etwas Neues an (Aufgabe, im Kalender einen Termin, bei Routinen eine Routine, bei Notizen eine Notiz), **Esc** schließt Dialog oder Detail-Panel, **⌘K** (Windows: Strg+K) öffnet die Suche, dort wählen **↑ ↓** und **Enter** einen Treffer.
- **Fokus-Timer:** „Fokus starten“ gibt es bei Lernblöcken, Kursen, Themen und Aufgaben. Auf der Seite startet und hält die **Leertaste** an. Der Timer läuft beim Wechseln der Seite und nach dem Neuladen weiter; Strecken unter einer Minute werden nicht gespeichert. Ohne Verbindung wartet die Lernzeit im Browser und wird später gesendet.
- Filter stehen in der Adresse (`/aufgaben?ansicht=heute&kurs=…`) und lassen sich als Lesezeichen speichern.
- **Kalender importieren** geht im Kalender rechts (am Handy unten) oder über die Einstellungen. Links aktualisieren sich alle paar Stunden, solange Planova offen ist.
- **Erinnerungen** stehen in der Glocke oben. Hinweise und Mitteilungen kommen nur, solange Planova in einem Tab offen ist.
- **Einstellungen** öffnet ein Klick auf den eigenen Namen unten links (am Handy: Menü oben rechts).
- Das Design (Hell, Dunkel, Auto) gilt pro Gerät; „Auto“ folgt dem System.
- Schriften (Inter Tight, Playfair Display) werden mitgeliefert, nicht von Google geladen.
