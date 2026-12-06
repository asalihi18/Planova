# Planova · Frontend

React 19, TypeScript und Vite; Daten über TanStack Query vom FastAPI-Backend.

## Starten

```bash
cd frontend
npm install        # nur beim ersten Mal
npm run dev
```

→ http://localhost:5173 (das Backend muss auf Port 8000 laufen, siehe `backend/README.md`).
Vite leitet alle Anfragen an `/api/…` an das Backend weiter, deshalb gibt es keine CORS-Probleme.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver mit Live-Neuladen |
| `npm run build` | Typprüfung und fertige Dateien in `dist/` |
| `npm run lint` | Code-Prüfung (oxlint) |

## Aufbau

```
src/
  main.tsx              Router, Query-Client, Schriften und Styles
  styles/               tokens.css (Farben aus dem Design, hell/dunkel), base.css, layout.css, tasks.css
  api/                  client.ts (fetch + Fehler), types.ts, queries.ts (alle Hooks)
  components/           Seitenleiste, Icons, Platzhalter
  features/tasks/       Aufgaben-Seite: Tabelle, Detail-Panel, Dialog, Gruppierung
  lib/                  Datumsformate, Beschriftungen, Dunkelmodus
```

## Bedienung

- **N** legt eine neue Aufgabe an, **Esc** schließt Dialog oder Detail-Panel, **⌘K** springt in die Suche.
- Filter stehen in der Adresse (`/aufgaben?ansicht=heute&kurs=…`) und lassen sich als Lesezeichen speichern.
- Der Dunkelmodus folgt dem System, bis man ihn in der Seitenleiste umschaltet.
- Schriften (Inter Tight, Playfair Display) werden mitgeliefert, nicht von Google geladen.
