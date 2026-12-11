"""HTTP-Endpunkte für Kurse und Themen (Bereich „Lernen“)."""
import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.courses import CourseRepository
from app.schemas.courses import (
    CourseCreate,
    CourseDetail,
    CourseOut,
    CourseUpdate,
    TopicCreate,
    TopicOut,
    TopicUpdate,
    WeakTopicOut,
)
from app.services.courses import CourseService

router = APIRouter(tags=["Lernen"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> CourseService:
    return CourseService(CourseRepository(db, user_id), now)


Service = Annotated[CourseService, Depends(get_service)]


# ---------- Kurse ----------

@router.get("/courses", response_model=list[CourseOut], summary="Kurse mit Fortschritt")
def list_courses(
    service: Service,
    status_: Annotated[Literal["active", "completed", "archived", "all"], Query(alias="status")] = "active",
):
    return service.list(status_)


@router.post("/courses", response_model=CourseDetail, status_code=status.HTTP_201_CREATED, summary="Kurs anlegen")
def create_course(data: CourseCreate, service: Service):
    return service.create(data)


@router.get("/courses/{course_id}", response_model=CourseDetail, summary="Kurs mit Themen")
def get_course(course_id: uuid.UUID, service: Service):
    return service.detail(course_id)


@router.patch("/courses/{course_id}", response_model=CourseDetail, summary="Kurs ändern, abschließen, archivieren")
def update_course(course_id: uuid.UUID, data: CourseUpdate, service: Service):
    return service.update(course_id, data)


@router.delete("/courses/{course_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Kurs löschen")
def delete_course(course_id: uuid.UUID, service: Service) -> Response:
    service.delete(course_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Themen ----------

@router.get("/topics/weak", response_model=list[WeakTopicOut], summary="Themen mit niedrigem Lernstand")
def weak_topics(
    service: Service,
    max_level: Annotated[int, Query(ge=0, le=3)] = 1,
    limit: Annotated[int, Query(ge=1, le=50)] = 5,
):
    return service.weak_topics(max_level, limit)


@router.post(
    "/courses/{course_id}/topics", response_model=TopicOut, status_code=status.HTTP_201_CREATED,
    summary="Thema hinzufügen",
)
def add_topic(course_id: uuid.UUID, data: TopicCreate, service: Service):
    return service.add_topic(course_id, data)


@router.patch("/topics/{topic_id}", response_model=TopicOut, summary="Thema ändern (Titel, Lernstand)")
def update_topic(topic_id: uuid.UUID, data: TopicUpdate, service: Service):
    return service.update_topic(topic_id, data)


@router.delete("/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Thema löschen")
def delete_topic(topic_id: uuid.UUID, service: Service) -> Response:
    service.delete_topic(topic_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
