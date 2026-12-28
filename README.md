# Planova

Studien-Organizer: Aufgaben, Kalender, Lernen, Notizen und Routinen an einem Ort.

| Ordner | Inhalt |
|---|---|
| [`backend/`](backend/README.md) | FastAPI, SQLAlchemy, Alembic · Datenbank bei Supabase (EU) |
| [`frontend/`](frontend/README.md) | React, TypeScript, Vite, TanStack Query |

## Lokal starten (zwei Terminals)

```bash
# 1 · Backend
source .venv/bin/activate
cd backend && uvicorn app.main:app --reload
```

```bash
# 2 · Frontend
cd frontend && npm run dev
```

Dann http://localhost:5173 öffnen.

## Stand

- ✅ Datenbankschema für alle Bereiche
- ✅ Aufgaben: API mit Tests und Oberfläche (Liste, Filter, Detail, Unteraufgaben, Wiederholungen, Dunkelmodus)
- ✅ Board für Aufgaben: To do, In Arbeit, Erledigt; verschieben per Ziehen oder Auswahl
- ✅ Login über Supabase (Registrieren, Anmelden, E-Mail-Link, Passwort zurücksetzen)
- ✅ Lernen: Kurse anlegen und bearbeiten, Themen mit Lernstand, Fortschritt, Prüfungen, ECTS und Notenschnitt
- ✅ Heute: Startseite mit Tagesüberblick, Zeitleiste (Termine, Lernblöcke, Aufgaben), nächstem Lernblock und Wochenbilanz
- ✅ Kalender: Woche, Tag, Monat; Termine mit Wiederholung (z. B. wöchentliche Vorlesungen), Lernblöcke, Fristen
- ✅ Routinen: täglich oder als Wochenziel, Abhaken, Streaks, Quote, Übersicht der letzten 26 Wochen; auch auf der Heute-Seite
- ✅ Notizen: Editor mit Überschriften, Listen und Checklisten, automatisches Speichern, Anheften, Tags, Suche, Kurse und Verknüpfungen mit Aufgaben, Terminen, Lernblöcken und anderen Notizen
- ✅ Bilder in Notizen: auswählen, einfügen oder hineinziehen, mit Beschreibung und Großansicht
- ✅ Suche (⌘K): Aufgaben, Termine, Notizen, Kurse und Routinen in einem Fenster, komplett mit der Tastatur bedienbar
- ✅ Handy: Tab-Leiste unten, Menü, Dialoge als Blatt von unten, Kalender mit drei Tagen oder Monat mit Punkten
- ✅ Fokus-Timer: Pomodoro mit Pausen für Kurse, Themen, Aufgaben und Lernblöcke; Lernzeit pro Tag, Woche und Kurs
- ✅ Profil und Einstellungen: Studium und Ziele, Design, Zeitzone, E-Mail und Passwort ändern, Daten herunterladen, Konto löschen
- ✅ Erinnerungen: Glocke mit Terminen, Lernblöcken, Fristen und Routinen, Hinweise in der App und als Mitteilung, einstellbar
- ✅ Kalender importieren: per Link oder Datei (.ics), mehrere gleichzeitig, automatischer Abgleich, Zuordnung zu Kursen
