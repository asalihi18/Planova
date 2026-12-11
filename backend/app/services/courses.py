"""Fachlogik für Kurse und Themen."""
import uuid
from datetime import datetime

from app.errors import NotFoundError
from app.models import Course, Topic
from app.repositories.courses import CourseRepository
from app.schemas.courses import CourseCreate, CourseUpdate, TopicCreate, TopicUpdate


class CourseService:
    def __init__(self, repo: CourseRepository, now: datetime):
        self.repo = repo
        self.now = now

    def _course_or_404(self, course_id: uuid.UUID) -> Course:
        course = self.repo.get(course_id)
        if course is None:
            raise NotFoundError("Kurs")
        return course

    def _topic_or_404(self, topic_id: uuid.UUID) -> Topic:
        topic = self.repo.get_topic(topic_id)
        if topic is None:
            raise NotFoundError("Thema")
        return topic

    # ---------- Kurse ----------

    def list(self, status: str) -> list[Course]:
        return self.repo.list_with_stats(None if status == "all" else status)

    def detail(self, course_id: uuid.UUID) -> Course:
        found = self.repo.list_with_stats(course_id=course_id)
        if not found:
            raise NotFoundError("Kurs")
        course = found[0]
        course.topics = self.repo.topics(course_id)
        return course

    def create(self, data: CourseCreate) -> Course:
        fields = data.model_dump(exclude={"topics"})
        course = Course(**fields, position=self.repo.next_course_position())
        self.repo.add(course)
        self.repo.flush()
        for i, title in enumerate(t.strip() for t in data.topics):
            if title:
                self.repo.add(Topic(course_id=course.id, title=title, position=i))
        self.repo.commit()
        return self.detail(course.id)

    def update(self, course_id: uuid.UUID, data: CourseUpdate) -> Course:
        course = self._course_or_404(course_id)
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(course, field, value)
        self.repo.commit()
        return self.detail(course.id)

    def delete(self, course_id: uuid.UUID) -> None:
        """Themen werden mitgelöscht; Aufgaben, Notizen usw. bleiben ohne Kurs erhalten."""
        self.repo.delete(self._course_or_404(course_id))
        self.repo.commit()

    # ---------- Themen ----------

    def add_topic(self, course_id: uuid.UUID, data: TopicCreate) -> Topic:
        self._course_or_404(course_id)
        topic = Topic(
            course_id=course_id,
            title=data.title,
            level=data.level,
            position=self.repo.next_topic_position(course_id),
            last_reviewed_at=self.now if data.level > 0 else None,
        )
        self.repo.add(topic)
        self.repo.commit()
        return topic

    def update_topic(self, topic_id: uuid.UUID, data: TopicUpdate) -> Topic:
        topic = self._topic_or_404(topic_id)
        changes = data.model_dump(exclude_unset=True)
        if "level" in changes and changes["level"] != topic.level:
            # Lernstand geändert → zählt als Beschäftigung mit dem Thema
            topic.last_reviewed_at = self.now if changes["level"] > 0 else None
        for field, value in changes.items():
            setattr(topic, field, value)
        self.repo.commit()
        return topic

    def delete_topic(self, topic_id: uuid.UUID) -> None:
        self.repo.delete(self._topic_or_404(topic_id))
        self.repo.commit()

    def weak_topics(self, max_level: int, limit: int) -> list[Topic]:
        result = []
        for topic, course in self.repo.weak_topics(max_level, limit):
            topic.course = course
            result.append(topic)
        return result
