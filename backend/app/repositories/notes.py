"""Datenbankzugriff für Notizen, Tags und Verknüpfungen. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import Text, and_, cast, delete, func, literal_column, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, aliased
from sqlalchemy.orm.attributes import flag_modified

from app.models import Course, Event, Note, NoteImage, NoteLink, NoteTag, StudyBlock, Tag, Task
from app.repositories.tasks import _escape_like

EXCERPT_SOURCE = 800          # so viele Zeichen reichen für die Vorschau in der Liste

LINK_MODEL = {"task": Task, "event": Event, "study_block": StudyBlock, "note": Note}
LINK_COLUMN = {
    "task": NoteLink.task_id,
    "event": NoteLink.event_id,
    "study_block": NoteLink.study_block_id,
    "note": NoteLink.linked_note_id,
}


def without_image_ids():
    """Notiztext, in dem die Suche keine Bild-Kennungen findet."""
    return func.regexp_replace(Note.content, r"\]\(planova:[0-9a-f-]*\)", "]()", "g")


def visible_text():
    """Notiztext, wie man ihn sieht: Der Editor maskiert Sonderzeichen (a\\_b, &lt;)."""
    text = func.replace(without_image_ids(), "\\", "")
    for entity, char in (("&lt;", "<"), ("&gt;", ">"), ("&amp;", "&")):
        text = func.replace(text, entity, char)
    return text


def german_match(q: str):
    """Deutsche Volltextsuche über den Index: findet andere Wortformen (Wahlen → Wahl)."""
    german = literal_column("'german'")
    query = func.websearch_to_tsquery(german, q)

    def found_in(content):
        return func.to_tsvector(german, func.coalesce(Note.title, "") + " " + func.coalesce(content, "")).op("@@")(query)

    # Der Index kennt nur den ganzen Text; Treffer in Bild-Kennungen fallen danach weg
    return and_(found_in(Note.content), found_in(without_image_ids()))


class NoteRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    # ---------- Notizen ----------

    def list(self, q: str | None, pinned: bool | None, course_id: uuid.UUID | None, tag: str | None):
        """Zeilen (id, title, start, pinned, course_id, created_at, updated_at); angeheftete zuerst."""
        stmt = select(
            Note.id, Note.title, func.left(Note.content, EXCERPT_SOURCE).label("start"), Note.pinned,
            Note.course_id, Note.created_at, Note.updated_at,
        ).where(Note.user_id == self.user_id)
        if pinned is not None:
            stmt = stmt.where(Note.pinned.is_(pinned))
        if course_id is not None:
            stmt = stmt.where(Note.course_id == course_id)
        if tag:
            stmt = stmt.where(Note.id.in_(self._notes_with_tag(Tag.name == tag)))
        if q and q.strip():
            text = q.strip()
            pattern = f"%{_escape_like(text)}%"
            stmt = stmt.where(
                or_(
                    Note.title.ilike(pattern, escape="\\"),
                    visible_text().ilike(pattern, escape="\\"),
                    without_image_ids().ilike(pattern, escape="\\"),
                    german_match(text),
                    Note.id.in_(self._notes_with_tag(Tag.name.ilike(f"%{_escape_like(text.lstrip('#'))}%", escape="\\"))),
                )
            )
        return self.db.execute(stmt.order_by(Note.pinned.desc(), Note.updated_at.desc(), Note.id)).all()

    def _notes_with_tag(self, condition):
        return (
            select(NoteTag.note_id)
            .join(Tag, Tag.id == NoteTag.tag_id)
            .where(NoteTag.user_id == self.user_id, condition)
        )

    def counts(self) -> tuple[int, int]:
        row = self.db.execute(
            select(func.count(), func.count().filter(Note.pinned)).where(Note.user_id == self.user_id)
        ).one()
        return row[0], row[1]

    def get(self, note_id: uuid.UUID) -> Note | None:
        return self.db.scalars(select(Note).where(Note.id == note_id, Note.user_id == self.user_id)).one_or_none()

    def owns_course(self, course_id: uuid.UUID) -> bool:
        return self._owns(Course, course_id)

    def _owns(self, model, obj_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).select_from(model).where(model.id == obj_id, model.user_id == self.user_id)
        ) == 1

    # ---------- Tags ----------

    def tags_of(self, note_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, list[str]]:
        rows = self.db.execute(
            select(NoteTag.note_id, Tag.name)
            .join(Tag, Tag.id == NoteTag.tag_id)
            .where(NoteTag.user_id == self.user_id, NoteTag.note_id.in_(note_ids))
            .order_by(Tag.name)
        )
        result: dict[uuid.UUID, list[str]] = {}
        for note_id, name in rows:
            result.setdefault(note_id, []).append(name)
        return result

    def tag_counts(self):
        return self.db.execute(
            select(Tag.name, func.count(NoteTag.note_id))
            .join(NoteTag, NoteTag.tag_id == Tag.id)
            .where(Tag.user_id == self.user_id)
            .group_by(Tag.name)
            .order_by(func.count(NoteTag.note_id).desc(), Tag.name)
        ).all()

    def set_tags(self, note_id: uuid.UUID, names: list[str]) -> None:
        self.db.execute(delete(NoteTag).where(NoteTag.note_id == note_id, NoteTag.user_id == self.user_id))
        if names:
            self.db.execute(
                insert(Tag)
                .values([{"user_id": self.user_id, "name": n} for n in names])
                .on_conflict_do_nothing(index_elements=["user_id", "name"])
            )
            ids = self.db.scalars(select(Tag.id).where(Tag.user_id == self.user_id, Tag.name.in_(names)))
            self.db.execute(
                insert(NoteTag)
                .values([{"user_id": self.user_id, "note_id": note_id, "tag_id": i} for i in ids])
                .on_conflict_do_nothing()
            )
        self.drop_unused_tags()

    def drop_unused_tags(self) -> None:
        used = select(NoteTag.tag_id).where(NoteTag.user_id == self.user_id)
        self.db.execute(delete(Tag).where(Tag.user_id == self.user_id, Tag.id.not_in(used)))

    # ---------- Bilder ----------

    def _used_elsewhere(self, note_id: uuid.UUID):
        return (
            select(Note.id)
            .where(Note.user_id == self.user_id, Note.id != note_id,
                   Note.content.contains("planova:" + cast(NoteImage.id, Text)))
            .exists()
        )

    def images_used(self, ids: set[uuid.UUID]) -> None:
        self.db.execute(
            update(NoteImage)
            .where(NoteImage.user_id == self.user_id, NoteImage.id.in_(ids), NoteImage.unused_since.is_not(None))
            .values(unused_since=None)
        )

    def images_removed(self, ids: set[uuid.UUID], note_id: uuid.UUID, now: datetime) -> None:
        """Nicht mehr in dieser Notiz: vormerken, außer eine andere zeigt das Bild noch."""
        self.db.execute(
            update(NoteImage)
            .where(NoteImage.user_id == self.user_id, NoteImage.id.in_(ids), ~self._used_elsewhere(note_id))
            .values(unused_since=now)
        )

    def delete_images(self, ids: set[uuid.UUID], note_id: uuid.UUID) -> None:
        self.db.execute(
            delete(NoteImage)
            .where(NoteImage.user_id == self.user_id, NoteImage.id.in_(ids), ~self._used_elsewhere(note_id))
            .execution_options(synchronize_session=False)
        )

    # ---------- Verknüpfungen ----------

    def links_of(self, note_id: uuid.UUID):
        """(NoteLink, Aufgabe, Termin, Lernblock, Notiz) – bei Notizen immer die jeweils andere Seite."""
        other = aliased(Note)
        return self.db.execute(
            select(NoteLink, Task, Event, StudyBlock, other)
            .outerjoin(Task, Task.id == NoteLink.task_id)
            .outerjoin(Event, Event.id == NoteLink.event_id)
            .outerjoin(StudyBlock, StudyBlock.id == NoteLink.study_block_id)
            .outerjoin(
                other,
                or_(
                    (NoteLink.note_id == note_id) & (other.id == NoteLink.linked_note_id),
                    (NoteLink.linked_note_id == note_id) & (other.id == NoteLink.note_id),
                ),
            )
            .where(
                NoteLink.user_id == self.user_id,
                or_(NoteLink.note_id == note_id, NoteLink.linked_note_id == note_id),
            )
            .order_by(NoteLink.created_at, NoteLink.id)
        ).all()

    def owns_target(self, kind: str, target_id: uuid.UUID) -> bool:
        return self._owns(LINK_MODEL[kind], target_id)

    def link_exists(self, note_id: uuid.UUID, kind: str, target_id: uuid.UUID) -> bool:
        same = (NoteLink.note_id == note_id) & (LINK_COLUMN[kind] == target_id)
        if kind == "note":
            same = or_(same, (NoteLink.note_id == target_id) & (NoteLink.linked_note_id == note_id))
        return self.db.scalar(
            select(func.count()).select_from(NoteLink).where(NoteLink.user_id == self.user_id, same)
        ) > 0

    def add_link(self, note_id: uuid.UUID, kind: str, target_id: uuid.UUID) -> None:
        self.db.add(NoteLink(user_id=self.user_id, note_id=note_id, **{LINK_COLUMN[kind].key: target_id}))

    def delete_link(self, note_id: uuid.UUID, link_id: uuid.UUID) -> bool:
        """Löscht die Verknüpfung, egal von welcher Seite aus."""
        result = self.db.execute(
            delete(NoteLink).where(
                NoteLink.id == link_id,
                NoteLink.user_id == self.user_id,
                or_(NoteLink.note_id == note_id, NoteLink.linked_note_id == note_id),
            )
        )
        return result.rowcount == 1

    def targets(self, kind: str, q: str | None, now: datetime, skip_note: uuid.UUID, limit: int):
        """Vorschläge zum Verknüpfen: offene Aufgaben, zeitlich nahe Einträge, zuletzt geänderte Notizen."""
        model = LINK_MODEL[kind]
        stmt = select(model).where(model.user_id == self.user_id)
        if q and q.strip():
            stmt = stmt.where(model.title.ilike(f"%{_escape_like(q.strip())}%", escape="\\"))
        if kind == "task":
            stmt = stmt.order_by(Task.done, Task.due_at.asc().nulls_last(), Task.created_at.desc())
        elif kind == "note":
            stmt = stmt.where(Note.id != skip_note, Note.title != "").order_by(Note.updated_at.desc())
        else:
            stmt = stmt.order_by(func.abs(func.extract("epoch", model.starts_at - now)))
        return list(self.db.scalars(stmt.limit(limit)))

    # ---------- Schreiben ----------

    def add(self, note: Note) -> None:
        note.user_id = self.user_id
        self.db.add(note)
        self.db.flush()

    def keep_updated_at(self, note: Note) -> None:
        """Anheften oder Kurs wechseln soll die Notiz nicht nach oben schieben."""
        flag_modified(note, "updated_at")

    def delete(self, note: Note) -> None:
        self.db.delete(note)
        self.db.flush()
        self.drop_unused_tags()

    def commit(self) -> None:
        self.db.commit()

    def refresh(self, obj) -> None:
        self.db.refresh(obj)
