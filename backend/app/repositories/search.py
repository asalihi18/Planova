"""Suche über alle Bereiche in einer einzigen Abfrage. Jeder Teil ist auf die user_id beschränkt."""
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Text, and_, case, cast, func, literal, null, or_, select, union_all
from sqlalchemy.orm import Session

from app.models import Course, Event, Habit, Note, NoteTag, Profile, StudyBlock, Subtask, Tag, Task, Topic
from app.repositories.calendar import visible_source
from app.repositories.notes import german_match, visible_text, without_image_ids
from app.repositories.tasks import _escape_like

SNIPPET_BEFORE = 300        # so viel Text vor und nach der Fundstelle wird geladen
SNIPPET_LENGTH = 1200


class SearchRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def timezone(self) -> str | None:
        return self.db.scalar(select(Profile.timezone).where(Profile.id == self.user_id))

    def search(self, q: str, words: list[str], now: datetime, limit: int):
        """Zeilen (kind, id, title, body, cut, detail, course_*, at, all_day, rule, ends_at, state, rank, total)."""
        self.q, self.words, self.now, self.limit = q, words, now, limit
        self.patterns = [f"%{_escape_like(w)}%" for w in words]
        parts = (
            self._tasks(), self._events(), self._blocks(), self._notes(), self._courses(), self._topics(), self._habits()
        )
        return self.db.execute(union_all(*parts)).all()

    # ---------- Bausteine ----------

    def _all_words(self, *fields):
        """Jedes Wort muss in mindestens einem der Felder vorkommen."""
        return and_(*(or_(*(self._contains(f, p) for f in fields)) for p in self.patterns))

    @staticmethod
    def _contains(field, pattern: str):
        # Ein Feld darf auch eine Funktion sein (Teilaufgaben, Tags)
        return field(pattern) if callable(field) else field.ilike(pattern, escape="\\")

    def _rank(self, title):
        """0 = genau der Titel · 1 = Titel beginnt so · 2 = alles im Titel · 3 = steht woanders"""
        return case(
            (func.lower(title) == self.q.lower(), 0),
            (title.ilike(f"{_escape_like(self.q)}%", escape="\\"), 1),
            (self._all_words(title), 2),
            else_=3,
        )

    def _body(self, column):
        """(Ausschnitt rund um das erste gefundene Wort, beginnt er mitten im Text?)"""
        found = (func.nullif(func.strpos(func.lower(column), w.lower()), 0) for w in self.words)
        start = func.greatest(func.coalesce(*found, 1) - SNIPPET_BEFORE, 1)
        return func.substr(column, start, SNIPPET_LENGTH), start > 1

    def _select(self, model, *, title, body=None, detail=None, at=None, all_day=None, rule=None, ends_at=None,
                state=None, course=True):
        text, cut = self._body(body) if body is not None else (cast(null(), Text), literal(False))
        rank = self._rank(title)
        stmt = select(
            literal(model.__tablename__).label("source"),
            model.id.label("id"),
            title.label("title"),
            text.label("body"),
            cut.label("cut"),
            cast(detail if detail is not None else null(), Text).label("detail"),
            (Course.id if course else cast(null(), Course.id.type)).label("course_id"),
            (Course.name if course else cast(null(), Text)).label("course_name"),
            (Course.color if course else cast(null(), Text)).label("course_color"),
            cast(at if at is not None else null(), DateTime(timezone=True)).label("at"),
            cast(all_day if all_day is not None else literal(False), Boolean).label("all_day"),
            cast(rule if rule is not None else null(), Text).label("rule"),
            cast(ends_at if ends_at is not None else null(), DateTime(timezone=True)).label("ends_at"),
            cast(state if state is not None else literal("open"), Text).label("state"),
            rank.label("rank"),
            func.count().over().label("total"),
        ).where(model.user_id == self.user_id)
        if course and model is not Course:
            stmt = stmt.outerjoin(Course, (Course.id == model.course_id) & (Course.user_id == self.user_id))
        return stmt, rank

    def _by_time(self, starts_at, series=None):
        """Kommendes vor Vergangenem, jeweils das Nächstliegende zuerst. Serien gelten als kommend."""
        past = starts_at < self.now
        if series is not None:
            past = and_(series.is_(None), past)
        return case((past, 1), else_=0), func.abs(func.extract("epoch", starts_at - self.now))

    # ---------- Bereiche ----------

    def _tasks(self):
        def in_subtasks(pattern):
            return (
                select(Subtask.id)
                .where(Subtask.task_id == Task.id, Subtask.user_id == self.user_id,
                       Subtask.title.ilike(pattern, escape="\\"))
                .exists()
            )

        matching = (
            select(func.string_agg(Subtask.title, " · "))
            .where(Subtask.task_id == Task.id, Subtask.user_id == self.user_id,
                   or_(*(Subtask.title.ilike(p, escape="\\") for p in self.patterns)))
            .correlate(Task)
            .scalar_subquery()
        )
        stmt, rank = self._select(
            Task, title=Task.title, body=Task.description, detail=matching, at=Task.due_at, all_day=Task.due_all_day,
            rule=Task.recurrence_rule, state=case((Task.done, "done"), else_="open"),
        )
        return (
            stmt.where(self._all_words(Task.title, Task.description, in_subtasks, Course.name, Course.short_name))
            .order_by(Task.done, rank, Task.due_at.asc().nulls_last(), Task.created_at.desc())
            .limit(self.limit)
        )

    def _events(self):
        stmt, rank = self._select(
            Event, title=Event.title, body=Event.description, detail=Event.location, at=Event.starts_at,
            all_day=Event.all_day, rule=Event.recurrence_rule, ends_at=Event.ends_at,
        )
        by_time = self._by_time(func.coalesce(Event.ends_at, Event.starts_at), Event.recurrence_rule)
        # Importierte Vorlesungen stehen einzeln in der Tabelle: je Titel nur den nächsten Termin zeigen
        per_title = (Event.source_id, Event.title, case((Event.source_id.is_(None), Event.id)))
        found = (
            select(Event.id, func.row_number().over(partition_by=per_title, order_by=by_time).label("nr"))
            .outerjoin(Course, (Course.id == Event.course_id) & (Course.user_id == self.user_id))
            .where(
                Event.user_id == self.user_id,
                visible_source(self.user_id),
                self._all_words(Event.title, Event.description, Event.location, Course.name, Course.short_name),
            )
            .subquery()
        )
        return (
            stmt.where(Event.id.in_(select(found.c.id).where(found.c.nr == 1)))
            .order_by(rank, *by_time)
            .limit(self.limit)
        )

    def _blocks(self):
        stmt, rank = self._select(
            StudyBlock, title=StudyBlock.title, detail=Topic.title, at=StudyBlock.starts_at, ends_at=StudyBlock.ends_at,
            state=case((StudyBlock.status == "planned", "open"), else_=StudyBlock.status),
        )
        return (
            stmt.outerjoin(Topic, (Topic.id == StudyBlock.topic_id) & (Topic.user_id == self.user_id))
            .where(self._all_words(StudyBlock.title, Topic.title, Course.name, Course.short_name))
            .order_by(rank, *self._by_time(StudyBlock.ends_at))
            .limit(self.limit)
        )

    def _notes(self):
        note_tags = (
            select(NoteTag.note_id)
            .join(Tag, Tag.id == NoteTag.tag_id)
            .where(NoteTag.note_id == Note.id, NoteTag.user_id == self.user_id)
        )
        names = (
            select(func.string_agg("#" + Tag.name, " "))
            .join(NoteTag, NoteTag.tag_id == Tag.id)
            .where(NoteTag.note_id == Note.id, NoteTag.user_id == self.user_id)
            .correlate(Note)
            .scalar_subquery()
        )

        def in_tags(pattern):
            return note_tags.where(Tag.name.ilike(pattern, escape="\\")).exists()

        stmt, rank = self._select(Note, title=Note.title, body=without_image_ids(), detail=names, at=Note.updated_at)
        return (
            stmt.where(
                or_(
                    self._all_words(Note.title, visible_text(), without_image_ids(), in_tags, Course.name, Course.short_name),
                    german_match(" ".join(self.words)),            # andere Wortformen: Wahlen → Wahl
                )
            )
            .order_by(rank, Note.updated_at.desc())
            .limit(self.limit)
        )

    def _courses(self):
        stmt, rank = self._select(
            Course, title=Course.name, detail=Course.lecturer, at=Course.exam_at,
            state=case((Course.status == "active", "open"), (Course.status == "completed", "done"), else_="archived"),
        )
        return (
            stmt.where(self._all_words(Course.name, Course.short_name, Course.lecturer))
            .order_by(case((Course.status == "active", 0), else_=1), rank, Course.position, Course.name)
            .limit(self.limit)
        )

    def _topics(self):
        stmt, rank = self._select(Topic, title=Topic.title)
        return (
            # Kursname allein reicht nicht: Sonst brächte jeder Kurstreffer alle seine Themen mit
            stmt.where(
                self._all_words(Topic.title, Course.name, Course.short_name),
                or_(*(Topic.title.ilike(p, escape="\\") for p in self.patterns)),
            )
            .order_by(rank, Course.name, Topic.position)
            .limit(self.limit)
        )

    def _habits(self):
        stmt, rank = self._select(
            Habit, title=Habit.title, body=Habit.description,
            state=case((Habit.archived_at.is_(None), "open"), else_="archived"),
        )
        return (
            stmt.where(self._all_words(Habit.title, Habit.description, Course.name, Course.short_name))
            .order_by(Habit.archived_at.is_not(None), rank, Habit.position)
            .limit(self.limit)
        )
