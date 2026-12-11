"""Datenbankzugriff für Kurse und Themen. Jede Abfrage ist auf die user_id beschränkt."""
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Course, Task, Topic


class CourseRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    # ---------- Kurse ----------

    def list_with_stats(self, status: str | None = None, course_id: uuid.UUID | None = None) -> list[Course]:
        """Kurse samt Kennzahlen; diese hängen als Attribute am Objekt (topics_total usw.)."""
        topic_stats = (
            select(
                Topic.course_id,
                func.count().label("total"),
                func.count().filter(Topic.level >= 2).label("understood"),
                func.sum(Topic.level).label("level_sum"),
            )
            .where(Topic.user_id == self.user_id)
            .group_by(Topic.course_id)
            .subquery()
        )
        task_stats = (
            select(Task.course_id, func.count().label("open"))
            .where(Task.user_id == self.user_id, Task.done.is_(False), Task.course_id.is_not(None))
            .group_by(Task.course_id)
            .subquery()
        )
        stmt = (
            select(
                Course,
                func.coalesce(topic_stats.c.total, 0),
                func.coalesce(topic_stats.c.understood, 0),
                func.coalesce(topic_stats.c.level_sum, 0),
                func.coalesce(task_stats.c.open, 0),
            )
            .outerjoin(topic_stats, topic_stats.c.course_id == Course.id)
            .outerjoin(task_stats, task_stats.c.course_id == Course.id)
            .where(Course.user_id == self.user_id)
            .order_by(Course.position, Course.name)
        )
        if status:
            stmt = stmt.where(Course.status == status)
        if course_id:
            stmt = stmt.where(Course.id == course_id)

        courses = []
        for course, total, understood, level_sum, open_tasks in self.db.execute(stmt):
            course.topics_total = total
            course.topics_understood = understood
            course.level_sum = int(level_sum)
            course.open_tasks = open_tasks
            courses.append(course)
        return courses

    def get(self, course_id: uuid.UUID) -> Course | None:
        return self.db.scalars(
            select(Course).where(Course.id == course_id, Course.user_id == self.user_id)
        ).one_or_none()

    def next_course_position(self) -> int:
        current = self.db.scalar(select(func.max(Course.position)).where(Course.user_id == self.user_id))
        return 0 if current is None else current + 1

    # ---------- Themen ----------

    def topics(self, course_id: uuid.UUID) -> list[Topic]:
        return list(
            self.db.scalars(
                select(Topic)
                .where(Topic.course_id == course_id, Topic.user_id == self.user_id)
                .order_by(Topic.position, Topic.created_at)
            )
        )

    def get_topic(self, topic_id: uuid.UUID) -> Topic | None:
        return self.db.scalars(
            select(Topic).where(Topic.id == topic_id, Topic.user_id == self.user_id)
        ).one_or_none()

    def next_topic_position(self, course_id: uuid.UUID) -> int:
        current = self.db.scalar(
            select(func.max(Topic.position)).where(Topic.course_id == course_id, Topic.user_id == self.user_id)
        )
        return 0 if current is None else current + 1

    def weak_topics(self, max_level: int, limit: int) -> list[tuple[Topic, Course]]:
        """Themen aktiver Kurse mit niedrigem Lernstand; Prüfungen, die bald sind, zuerst."""
        stmt = (
            select(Topic, Course)
            .join(Course, Course.id == Topic.course_id)
            .where(Topic.user_id == self.user_id, Course.status == "active", Topic.level <= max_level)
            .order_by(Topic.level, Course.exam_at.asc().nulls_last(), Course.position, Topic.position)
            .limit(limit)
        )
        return [(t, c) for t, c in self.db.execute(stmt)]

    # ---------- Schreiben ----------

    def add(self, obj: Course | Topic) -> None:
        obj.user_id = self.user_id
        self.db.add(obj)

    def delete(self, obj: Course | Topic) -> None:
        self.db.delete(obj)

    def commit(self) -> None:
        self.db.commit()

    def flush(self) -> None:
        self.db.flush()
