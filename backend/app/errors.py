"""Fachliche Fehler und wie sie als HTTP-Antwort aussehen."""
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class NotFoundError(Exception):
    def __init__(self, what: str = "Eintrag"):
        self.message = f"{what} nicht gefunden"


class InvalidReferenceError(Exception):
    """Verweis auf etwas, das es nicht gibt oder das einem anderen Konto gehört."""

    def __init__(self, field: str, message: str):
        self.field = field
        self.message = message


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(NotFoundError)
    async def _not_found(_: Request, exc: NotFoundError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": exc.message})

    @app.exception_handler(InvalidReferenceError)
    async def _invalid_ref(_: Request, exc: InvalidReferenceError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={"detail": [{"loc": ["body", exc.field], "msg": exc.message, "type": "invalid_reference"}]},
        )
