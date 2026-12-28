"""Fachlogik für Notizen: Vorschautext, Tags, Verknüpfungen."""
import re
import uuid
from datetime import datetime

from app.errors import InvalidReferenceError, NotFoundError
from app.models import Note
from app.repositories.notes import NoteRepository
from app.schemas.notes import (
    LinkCreate,
    LinkOut,
    LinkTarget,
    NoteCreate,
    NoteList,
    NoteListItem,
    NoteOut,
    NoteUpdate,
    TagOut,
)

EXCERPT_LENGTH = 160

_BLOCK_START = re.compile(r"^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)")
_LINK = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
_IMAGE = re.compile(r"\]\(planova:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\)")
_MARKS = re.compile(r"(\*\*|__|~~|\+\+|==|`)")
_EMPHASIS = re.compile(r"(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])|(?<![\w_])_(?=\S)(.+?)(?<=\S)_(?![\w_])")
_ESCAPE = re.compile(r"\\([\\`*_{}\[\]()#+\-.!>~|])")


def plain_text(markdown: str) -> str:
    """Markdown als einfacher Text in einer Zeile."""
    parts = []
    for line in markdown.splitlines():
        if re.fullmatch(r"\s*(?:```.*|-{3,}|\*{3,}|_{3,})\s*", line):
            continue
        line = _BLOCK_START.sub("", line)
        line = _LINK.sub(r"\1", line)
        line = _MARKS.sub("", line)
        line = _EMPHASIS.sub(lambda m: m.group(1) or m.group(2), line)
        line = _ESCAPE.sub(r"\1", line).replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
        if line.strip():
            parts.append(" ".join(line.split()))
    return " ".join(parts)


def excerpt(markdown: str, length: int = EXCERPT_LENGTH) -> str:
    """Die ersten Zeilen für die Vorschau in der Liste."""
    text = plain_text(markdown)
    if not text and _IMAGE.search(markdown):
        return "Bild"
    if len(text) <= length:
        return text
    return text[:length].rsplit(" ", 1)[0].rstrip(" ,.;:") + " …"


def image_ids(markdown: str) -> set[uuid.UUID]:
    """Die Bilder, die ein Notiztext zeigt."""
    return {uuid.UUID(i) for i in _IMAGE.findall(markdown)}


class NoteService:
    def __init__(self, repo: NoteRepository, now: datetime):
        self.repo = repo
        self.now = now

    # ---------- Lesen ----------

    def list(self, q: str | None, pinned: bool | None, course_id: uuid.UUID | None, tag: str | None) -> NoteList:
        rows = self.repo.list(q, pinned, course_id, tag)
        tags = self.repo.tags_of([r.id for r in rows]) if rows else {}
        total, pinned_total = self.repo.counts()
        return NoteList(
            total=total,
            pinned_total=pinned_total,
            items=[
                NoteListItem(
                    id=r.id, title=r.title, excerpt=excerpt(r.start), pinned=r.pinned, course_id=r.course_id,
                    tags=tags.get(r.id, []), created_at=r.created_at, updated_at=r.updated_at,
                )
                for r in rows
            ],
        )

    def tags(self) -> list[TagOut]:
        return [TagOut(name=name, count=count) for name, count in self.repo.tag_counts()]

    def _get_or_404(self, note_id: uuid.UUID) -> Note:
        note = self.repo.get(note_id)
        if note is None:
            raise NotFoundError("Notiz")
        return note

    def get(self, note_id: uuid.UUID) -> NoteOut:
        return self._view(self._get_or_404(note_id))

    def _view(self, note: Note) -> NoteOut:
        return NoteOut(
            id=note.id, title=note.title, content=note.content, pinned=note.pinned, course_id=note.course_id,
            tags=self.repo.tags_of([note.id]).get(note.id, []), links=self._links(note.id),
            created_at=note.created_at, updated_at=note.updated_at,
        )

    # ---------- Schreiben ----------

    def _check_course(self, course_id: uuid.UUID | None) -> None:
        if course_id is not None and not self.repo.owns_course(course_id):
            raise InvalidReferenceError("course_id", "Kurs nicht gefunden")

    def create(self, data: NoteCreate) -> NoteOut:
        self._check_course(data.course_id)
        note = Note(**data.model_dump(exclude={"tags"}))
        self.repo.add(note)
        if images := image_ids(note.content):
            self.repo.images_used(images)
        if data.tags:
            self.repo.set_tags(note.id, data.tags)
        self.repo.commit()
        self.repo.refresh(note)
        return self._view(note)

    def update(self, note_id: uuid.UUID, data: NoteUpdate) -> NoteOut:
        note = self._get_or_404(note_id)
        changes = data.model_dump(exclude_unset=True)
        if "course_id" in changes:
            self._check_course(changes["course_id"])
        tags = changes.pop("tags", None)
        text_changed = any(f in changes and changes[f] != getattr(note, f) for f in ("title", "content"))
        before = image_ids(note.content)
        after = image_ids(changes.get("content", note.content))
        for field, value in changes.items():
            setattr(note, field, value)
        if added := after - before:
            self.repo.images_used(added)
        if removed := before - after:
            self.repo.images_removed(removed, note.id, self.now)
        if not text_changed:
            self.repo.keep_updated_at(note)
        if tags is not None:
            self.repo.set_tags(note.id, tags)
        self.repo.commit()
        self.repo.refresh(note)
        return self._view(note)

    def delete(self, note_id: uuid.UUID) -> None:
        note = self._get_or_404(note_id)
        if images := image_ids(note.content):
            self.repo.delete_images(images, note.id)
        self.repo.delete(note)
        self.repo.commit()

    # ---------- Verknüpfungen ----------

    @staticmethod
    def _target(kind: str, obj) -> LinkTarget:
        return LinkTarget(
            kind=kind,
            target_id=obj.id,
            title=obj.title or "Ohne Titel",
            at=getattr(obj, "starts_at", None) or getattr(obj, "due_at", None),
            recurring=kind == "event" and bool(obj.recurrence_rule),
            done=(kind == "task" and obj.done) or (kind == "study_block" and obj.status == "done"),
        )

    def _links(self, note_id: uuid.UUID) -> list[LinkOut]:
        result = []
        for link, task, event, block, note in self.repo.links_of(note_id):
            kind, obj = next(
                (k, o) for k, o in (("task", task), ("event", event), ("study_block", block), ("note", note)) if o
            )
            result.append(LinkOut(id=link.id, **self._target(kind, obj).model_dump()))
        return result

    def targets(self, note_id: uuid.UUID, q: str | None, per_kind: int = 5) -> list[LinkTarget]:
        self._get_or_404(note_id)
        linked = {(link.kind, link.target_id) for link in self._links(note_id)}
        result = []
        for kind in ("task", "event", "study_block", "note"):
            rows = self.repo.targets(kind, q, self.now, note_id, per_kind + len(linked))
            result.extend([self._target(kind, o) for o in rows if (kind, o.id) not in linked][:per_kind])
        return result

    def add_link(self, note_id: uuid.UUID, data: LinkCreate) -> NoteOut:
        note = self._get_or_404(note_id)
        if data.kind == "note" and data.target_id == note_id:
            raise InvalidReferenceError("target_id", "Eine Notiz kann nicht mit sich selbst verknüpft werden")
        if not self.repo.owns_target(data.kind, data.target_id):
            raise InvalidReferenceError("target_id", "Eintrag nicht gefunden")
        if not self.repo.link_exists(note_id, data.kind, data.target_id):
            self.repo.add_link(note_id, data.kind, data.target_id)
            self.repo.commit()
        return self._view(note)

    def delete_link(self, note_id: uuid.UUID, link_id: uuid.UUID) -> NoteOut:
        note = self._get_or_404(note_id)
        if not self.repo.delete_link(note_id, link_id):
            raise NotFoundError("Verknüpfung")
        self.repo.commit()
        return self._view(note)
