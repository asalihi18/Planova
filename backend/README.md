# Planova · Backend

FastAPI, SQLAlchemy 2 und Alembic; Datenbank und Login über Supabase (PostgreSQL, EU).

## Einrichten

```bash
python3 -m venv .venv && source .venv/bin/activate   # im Ordner Planova
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env                 # danach Passwort eintragen
```

## Starten

```bash
cd backend
uvicorn app.main:app --reload
```

- http://localhost:8000/health → prüft API und Datenbank
- http://localhost:8000/docs → alle Endpunkte zum Ausprobieren

## Datenbank ändern

1. Modell in `app/models.py` anlegen oder ändern.
2. `alembic revision --autogenerate -m "kurze beschreibung"`
3. Neue Datei in `migrations/versions/` prüfen. **Bei neuen Tabellen** am Ende von `upgrade()` ergänzen:
   `op.execute("ALTER TABLE public.<tabelle> ENABLE ROW LEVEL SECURITY")`
4. `alembic upgrade head`

`alembic check` zeigt, ob Modelle und Datenbank übereinstimmen.

## Tabellen

| Bereich | Tabellen |
|---|---|
| Konto | `profiles` (wird beim Registrieren automatisch angelegt) |
| Lernen | `courses`, `topics`, `focus_sessions` |
| Aufgaben | `tasks`, `subtasks` |
| Kalender | `events`, `study_blocks`, `calendar_sources` (.ics-Import) |
| Notizen | `notes` (mit Volltextsuche), `tags`, `note_tags`, `note_links` |
| Routinen | `habits`, `habit_logs` |

Alle Tabellen haben `user_id` → `auth.users`. Wird ein Konto gelöscht, verschwinden auch alle Daten.
Row Level Security ist überall aktiv; ohne Policies ist die öffentliche Supabase-API dadurch gesperrt.
Das Backend muss deshalb **jede Abfrage selbst nach `user_id` filtern**.
