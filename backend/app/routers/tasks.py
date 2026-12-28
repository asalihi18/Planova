"""HTTP-Endpunkte für Aufgaben und Unteraufgaben."""
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.tasks import TaskRepository
from app.schemas.tasks import (
    Priority,
    Status,
    SubtaskCreate,
    SubtaskUpdate,
    TaskCompleteOut,
    TaskCounts,
    TaskCreate,
    TaskMove,
    TaskOut,
    TaskUpdate,
    View,
)
from app.services.tasks import TaskService

router = APIRouter(prefix="/tasks", tags=["Aufgaben"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> TaskService:
    return TaskService(TaskRepository(db, user_id), now)


Service = Annotated[TaskService, Depends(get_service)]


@router.get("", response_model=list[TaskOut], summary="Aufgaben auflisten")
def list_tasks(
    service: Service,
    view: Annotated[View, Query(description="all · today (inkl. überfällig) · week · overdue")] = "all",
    status_: Annotated[Status, Query(alias="status")] = "open",
    priority: Annotated[list[Priority] | None, Query()] = None,
    course_id: uuid.UUID | None = None,
    q: Annotated[str | None, Query(max_length=100, description="Suche in Titel und Beschreibung")] = None,
):
    return service.list(view=view, status=status_, priorities=priority, course_id=course_id, q=q)


@router.get("/counts", response_model=TaskCounts, summary="Anzahl offener Aufgaben je Reiter")
def task_counts(service: Service):
    return service.counts()


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED, summary="Aufgabe anlegen")
def create_task(data: TaskCreate, service: Service):
    return service.create(data)


@router.get("/{task_id}", response_model=TaskOut, summary="Eine Aufgabe")
def get_task(task_id: uuid.UUID, service: Service):
    return service.get(task_id)


@router.patch("/{task_id}", response_model=TaskOut, summary="Aufgabe ändern")
def update_task(task_id: uuid.UUID, data: TaskUpdate, service: Service):
    return service.update(task_id, data)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Aufgabe löschen")
def delete_task(task_id: uuid.UUID, service: Service) -> Response:
    service.delete(task_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{task_id}/complete", response_model=TaskCompleteOut, summary="Als erledigt markieren")
def complete_task(task_id: uuid.UUID, service: Service):
    task, follow_up = service.complete(task_id)
    return {"task": task, "next": follow_up}


@router.post("/{task_id}/reopen", response_model=TaskOut, summary="Wieder öffnen")
def reopen_task(task_id: uuid.UUID, service: Service):
    return service.reopen(task_id)


@router.put("/{task_id}/status", response_model=TaskCompleteOut, summary="Im Board verschieben: todo · doing · done")
def move_task(task_id: uuid.UUID, data: TaskMove, service: Service):
    task, follow_up = service.move(task_id, data.status)
    return {"task": task, "next": follow_up}


@router.post(
    "/{task_id}/subtasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED,
    summary="Unteraufgabe hinzufügen",
)
def add_subtask(task_id: uuid.UUID, data: SubtaskCreate, service: Service):
    return service.add_subtask(task_id, data)


@router.patch("/{task_id}/subtasks/{subtask_id}", response_model=TaskOut, summary="Unteraufgabe ändern")
def update_subtask(task_id: uuid.UUID, subtask_id: uuid.UUID, data: SubtaskUpdate, service: Service):
    return service.update_subtask(task_id, subtask_id, data)


@router.delete("/{task_id}/subtasks/{subtask_id}", response_model=TaskOut, summary="Unteraufgabe löschen")
def delete_subtask(task_id: uuid.UUID, subtask_id: uuid.UUID, service: Service):
    return service.delete_subtask(task_id, subtask_id)
