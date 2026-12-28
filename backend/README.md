# Planova · Backend

FastAPI, SQLAlchemy 2 und Alembic; Datenbank und Login über Supabase (PostgreSQL, EU).

## Einrichten

```bash
python3 -m venv .venv && source .venv/bin/activate   # im Ordner Planova
pip install -r backend/requirements-dev.txt         # inkl. Test-Werkzeuge
cp backend/.env.example backend/.env                 # danach Passwort und SUPABASE_URL eintragen
```

## Starten

```bash
cd backend
uvicorn app.main:app --reload
```

- http://localhost:8000/health → prüft API und Datenbank
- http://localhost:8000/docs → alle Endpunkte zum Ausprobieren

### Anmeldung

Angemeldet wird im Frontend über Supabase Auth. Jede Anfrage an die API schickt das Zugangs-Token mit
(`Authorization: Bearer …`). Das Backend prüft die Signatur mit dem öffentlichen Schlüssel des
Projekts (`SUPABASE_URL/auth/v1/.well-known/jwks.json`, ES256), außerdem Ablaufzeit, Aussteller und
Zielgruppe. Ein geheimer Schlüssel wird dafür nicht gebraucht. Ohne gültiges Token antwortet die API mit `401`.

In `/docs` kann man über **Authorize** ein Token eintragen, z. B. aus dem Browser
(Entwicklertools → Application → Local Storage → `sb-…-auth-token` → `access_token`).

## Aufgaben-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/tasks` | Liste. Filter: `view` (all · today · week · overdue), `status` (open · done · all), `priority` (mehrfach), `course_id`, `q` |
| GET | `/tasks/counts` | Zahlen für die Reiter (offen: alle, heute, Woche, überfällig, hohe Priorität) |
| POST | `/tasks` | Anlegen, optional mit `subtasks: ["…"]` |
| GET · PATCH · DELETE | `/tasks/{id}` | Lesen, teilweise ändern (`null` löscht einen Wert), löschen |
| POST | `/tasks/{id}/complete` · `/reopen` | Erledigen bzw. wieder öffnen |
| PUT | `/tasks/{id}/status` | Im Board verschieben: `todo` · `doing` · `done` (wie Erledigen) |
| POST | `/tasks/{id}/subtasks` | Unteraufgabe hinzufügen |
| PATCH · DELETE | `/tasks/{id}/subtasks/{sid}` | Unteraufgabe ändern (`done`, `title`, `position`) oder löschen |

- **Heute** enthält auch Überfälliges; Tages- und Wochengrenzen gelten in der Zeitzone aus dem Profil (Woche Mo–So).
- Zeitangaben immer mit Zeitzone schicken, z. B. `2026-12-04T18:00:00+01:00`.
- **Wiederholungen** als iCal-Regel, z. B. `FREQ=WEEKLY;BYDAY=MO`. Beim Erledigen entsteht die nächste Aufgabe
  (gleiche Uhrzeit, Unteraufgaben wieder offen); die Regel wandert auf die neue Aufgabe.
- Kurs und Thema müssen dem eigenen Konto gehören, sonst `422`. Fremde Aufgaben liefern `404`.

## Lernen-API (Kurse und Themen)

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/courses` | Kurse mit Kennzahlen. Filter `status`: active (Standard) · completed · archived · all |
| POST | `/courses` | Anlegen, optional mit `topics: ["…"]` |
| GET · PATCH · DELETE | `/courses/{id}` | Kurs mit Themen lesen, teilweise ändern (auch `status`, `grade`), löschen |
| POST | `/courses/{id}/topics` | Thema hinzufügen |
| PATCH · DELETE | `/topics/{id}` | Thema ändern (`title`, `level`, `position`) oder löschen |
| GET | `/topics/weak` | Themen aktiver Kurse mit niedrigem Lernstand (`max_level`, `limit`); nahe Prüfungen zuerst |

- **Lernstand** pro Thema: 0 offen · 1 gelesen · 2 verstanden · 3 wiederholt. Ändert er sich, wird `last_reviewed_at` gesetzt.
- **Fortschritt** eines Kurses = Summe der Lernstände / (3 × Anzahl Themen), in Prozent. Dazu kommen
  `topics_total`, `topics_understood` (Stufe ≥ 2) und `open_tasks`.
- **Farben** sind Namen aus dem Design (`bx-700`, `ol-600`, …), andere Werte ergeben `422`.
- **Löschen** eines Kurses löscht seine Themen; Aufgaben bleiben erhalten, nur ohne Kurs.

## Kalender-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/calendar?start=…&end=…` | Termine (Serien aufgefächert), Lernblöcke und Fristen im Zeitraum (höchstens 62 Tage) |
| POST | `/events` | Termin anlegen (`category`: lecture · appointment · private) |
| GET · PATCH · DELETE | `/events/{id}` | Termin lesen, ändern, löschen; bei Serien gilt das für die ganze Serie |
| POST | `/study-blocks` | Lernblock planen (optional mit Kurs, Thema, Aufgabe) |
| GET · PATCH · DELETE | `/study-blocks/{id}` | Lernblock ändern (auch `status`: planned · done · skipped) oder löschen |

- **Serien** als iCal-Regel, z. B. `FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270129T235959`. Sie werden in der Zeitzone
  aus dem Profil aufgefächert: „jeden Montag 10:00“ bleibt 10:00, auch nach der Zeitumstellung.
  Jedes Vorkommen hat `series_starts_at` (Beginn der Serie) zum Bearbeiten.
- **Ganztägig**: `starts_at` = Mitternacht des ersten Tags, `ends_at` = Mitternacht des letzten Tags (oder leer).
- **Fristen** sind Aufgaben mit Fälligkeit im Zeitraum (offen und erledigt).
- Wird ein Lernblock einem anderen Kurs zugeordnet, fällt ein unpassendes Thema weg.

## Importierte Kalender

Funktioniert mit jeder Uni und jedem Programm, das Termine im iCal-Format (.ics) anbietet.

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/calendar-sources` | Alle importierten Kalender (der Link selbst wird nie ausgegeben, nur der Server-Name) |
| POST | `/calendar-sources` | Hinzufügen: `url` oder `ics` (Inhalt einer Datei) |
| PATCH / DELETE | `/calendar-sources/{id}` | Name, Farbe, Art, Sichtbarkeit, neuer Link / mit allen Terminen entfernen |
| POST | `/calendar-sources/{id}/sync` | Jetzt abgleichen; bei Dateien den neuen Inhalt als `ics` mitschicken |
| POST | `/calendar-sources/refresh` | Alle Links abgleichen, deren Stand älter als 3 Stunden ist |
| GET / PUT | `/calendar-sources/{id}/titles` | Titel mit Kurs und Vorschlag / Kurse zuordnen |

- Übernommen werden Termine von 180 Tagen zurück bis 400 Tage voraus. Serien werden in einzelne Termine aufgelöst, damit Ausfälle und Verschiebungen stimmen (`services/ics.py`).
- Was im Kalender fehlt, wird gelöscht. Ältere Termine bleiben, weil viele Unis nur das laufende Semester liefern.
- Importierte Termine sind fest. Nur Kurs und Erinnerung lassen sich setzen und gelten für alle Termine mit demselben Titel (`title_settings`).
- Der Abruf läuft über den Server (`services/ics_fetch.py`). Interne Adressen sind gesperrt, auch bei Weiterleitungen; erlaubt sind höchstens 5 MB und 20 Sekunden.

## Routinen-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/habits` | Alles für die Seite: Routinen mit Streak und Quote, archivierte, Zusammenfassung, letzte 26 Wochen (`heat`) |
| POST | `/habits` | Anlegen (`frequency`: daily · weekly; bei weekly `target_per_week` 1–7, optional `preferred_days` 1 = Mo … 7 = So) |
| PATCH · DELETE | `/habits/{id}` | Ändern, archivieren (`archived: true`) bzw. samt Verlauf löschen |
| PUT · DELETE | `/habits/{id}/days/{JJJJ-MM-TT}` | Tag abhaken bzw. Haken entfernen; nachtragen geht, Zukunft ergibt `422` |

- **Streak** täglich = Tage in Folge, Wochenziel = Wochen in Folge mit erreichtem Ziel. Heute bzw. die laufende Woche
  darf noch offen sein. Die Gesamt-Streak zählt Tage mit mindestens einer erledigten Routine.
- **Quote** = geschafft / vorgesehen, höchstens 26 Wochen. In der laufenden Woche zählt nur als verpasst, was nicht mehr aufzuholen ist.
- **`due_today`**: tägliche immer; Wochenziele an bevorzugten Tagen oder wenn es ohne heute nicht mehr reicht.
- `remind_at` ist die Uhrzeit (Ortszeit) für die Anzeige; Benachrichtigungen gibt es noch nicht.
- Die Rechenregeln stehen in `app/services/habit_stats.py` (ohne Datenbank, eigene Tests).

Außerdem: `GET /me` (eigenes Profil inkl. ECTS-Ziel).

Aufbau: `routers/` (HTTP) → `services/` (Logik) → `repositories/` (Datenbank), Formate in `schemas/`.

## Notizen-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/notes?q=&pinned=&course_id=&tag=` | Liste mit Textauszug: angeheftete zuerst, dann zuletzt geändert |
| POST | `/notes` | Anlegen, alle Felder optional |
| GET · PATCH · DELETE | `/notes/{id}` | Notiz mit Text (Markdown), Tags und Verknüpfungen lesen, ändern, löschen |
| GET | `/notes/tags` | Verwendete Tags mit Anzahl |
| GET | `/notes/{id}/link-targets?q=` | Vorschläge zum Verknüpfen: Aufgaben, Termine, Lernblöcke, Notizen |
| POST | `/notes/{id}/links` | Verknüpfen (`kind`: task · event · study_block · note, `target_id`) |
| DELETE | `/notes/{id}/links/{link_id}` | Verknüpfung entfernen |

- Tags werden vereinheitlicht (`#Kapitel 7` → `kapitel-7`); `tags` in PATCH ersetzt die ganze Liste, unbenutzte Tags verschwinden.
- Nur Titel und Text ändern `updated_at`. Anheften, Kurs und Tags lassen die Reihenfolge unter „Zuletzt“ gleich.
- Verknüpfungen zwischen zwei Notizen sind auf beiden Seiten sichtbar.

### Bilder

| Methode | Pfad | Zweck |
|---|---|---|
| PUT | `/note-images/{id}` | Bild speichern; Inhalt der Anfrage ist die Datei, die Kennung (UUID) vergibt das Frontend |
| GET | `/note-images/{id}` | Bild laden |

- Im Notiztext steht `![Beschreibung](planova:<id>)`. Die Bilder liegen in der Datenbank (`note_images`), so gelten dieselben Zugriffsregeln wie überall.
- Erlaubt sind JPG, PNG, WebP und GIF, erkannt am Inhalt; höchstens 5 MB je Bild und 50 MB je Konto.
- Bilder, die in keiner Notiz mehr stehen, werden nach einer Woche beim nächsten Hochladen gelöscht (vorher geht noch „Rückgängig“). Mit der Notiz verschwinden ihre Bilder sofort, außer eine andere zeigt sie noch.
- Gesucht wird in Titel, Text und Tags, auch nach Wortteilen und Wortformen (deutsche Volltextsuche).

## Suche-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/search?q=` | Durchsucht alle Bereiche; Treffer gruppiert nach `tasks`, `calendar`, `notes`, `courses`, `habits` |

- Jedes Wort muss im Eintrag vorkommen, egal wo: `netze übung` findet „Übung 4“ im Kurs „Netze“. Durchsucht werden auch
  Beschreibungen, Teilaufgaben, Orte, Tags, Vortragende und Themen.
- Reihenfolge: genau der Titel, Titelanfang, im Titel, sonst im Text. Erledigtes steht hinten, kommende Termine vor vergangenen.
- Pro Bereich höchstens 20 Treffer; `total` zählt alle. Serien zeigen den nächsten Termin.
- Alles läuft in einer einzigen Datenbankabfrage (`app/repositories/search.py`).

## Fokus-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/focus` | Lernzeit heute und diese Woche, Minuten Mo bis So, Zeit pro Kurs, heutige Einträge |
| POST | `/focus/sessions` | Eine gelernte Strecke speichern (`started_at`, `ended_at`, optional Kurs, Lernblock oder Aufgabe) |
| DELETE | `/focus/sessions/{id}` | Eintrag löschen |

- Der Timer selbst läuft im Browser. Gespeichert wird jede Strecke ohne Unterbrechung, Pausen zählen nicht.
- Doppelt gesendete Strecken (gleicher `started_at`) werden nur einmal gespeichert, die App darf also gefahrlos wiederholen.
- Eine Strecke dauert höchstens 3 Stunden. Zeit für eine Aufgabe zählt auch in `tracked_minutes` der Aufgabe.

## Erinnerungen-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/reminders` | Fällige Erinnerungen und die der nächsten 24 Stunden, dazu `seen_at` |
| PUT | `/reminders/seen` | Alle bisherigen als gesehen markieren (gilt auf allen Geräten) |

Erinnerungen werden nicht gespeichert, sondern bei jeder Abfrage berechnet. Erledigtes und Vergangenes verschwindet
darum von selbst. Gespeichert ist nur in `reminder_state`, bis wann alles gesehen wurde.

- Vorgaben im Profil (`PATCH /me`, leer = aus): `notify_events_minutes` (Termine und Lernblöcke), `notify_deadlines_days`, `notify_habits_at`
- Eigene Erinnerung an Aufgabe oder Termin: `remind_minutes_before`; leer = Vorgabe, `-1` = keine
- Fristen erinnern um 9:00 am eingestellten Tag, ganztägige Termine um 9:00
- Verpasste Fristen bleiben 7 Tage in der Liste
- Routinen mit eigener Uhrzeit erinnern einzeln, die übrigen gesammelt zu `notify_habits_at`

## Konto-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/me` | Eigenes Profil |
| PATCH | `/me` | Profil ändern (nur mitgeschickte Felder): Name, Studiengang, Semester, ECTS, Ziel-Schnitt, Wochenziel, Zeitzone, Erinnerungen |
| GET | `/me/export?format=json` | Alle eigenen Daten; `csv` liefert ein ZIP mit einer Datei je Tabelle und den Bildern |
| POST | `/me/delete` | Konto endgültig löschen; `email` muss zur Bestätigung stimmen |

- Neue Tabellen mit `user_id` sind im Export automatisch dabei.
- Beim Löschen wird die Zeile in `auth.users` entfernt, die Datenbank löscht alles andere mit (`ON DELETE CASCADE`). Ein geheimer Supabase-Schlüssel ist dafür nicht nötig.
- E-Mail und Passwort ändert das Frontend direkt bei Supabase, das Backend sieht sie nicht.

## Tests

```bash
cd backend
pytest
```

Die Tests laufen gegen die Supabase-Datenbank, jeder in einer eigenen Transaktion, die danach
zurückgerollt wird. Es bleibt nichts zurück. Die Anmeldung wird mit einem
selbst erzeugten Schlüsselpaar getestet (`tests/test_auth.py`). „Jetzt“ ist in den Tests fest auf Fr 4.12.2026, 11:50 Uhr gesetzt.

Meldet Planova „Die Datenbank ist nicht aktuell“, fehlt eine Migration: `alembic upgrade head`.

Meldet die Datenbank `tenant/user … not found`, ist das Supabase-Projekt vermutlich pausiert (im Gratis-Tarif
nach etwa einer Woche ohne Nutzung): im Supabase-Dashboard öffnen und wiederherstellen.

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
| Kalender | `events`, `study_blocks`, `calendar_sources` (importierte Kalender) |
| Notizen | `notes` (mit Volltextsuche), `note_images`, `tags`, `note_tags`, `note_links` |
| Routinen | `habits`, `habit_logs` |
| Erinnerungen | `reminder_state` (bis wann alles gesehen wurde) |

Alle Tabellen haben `user_id` → `auth.users`. Wird ein Konto gelöscht, verschwinden auch alle Daten.
Row Level Security ist überall aktiv; ohne Policies ist die öffentliche Supabase-API dadurch gesperrt.
Das Backend muss deshalb **jede Abfrage selbst nach `user_id` filtern**.
