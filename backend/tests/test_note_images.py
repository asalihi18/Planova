"""Tests für Bilder in Notizen. „Jetzt“ ist Fr 4.12.2026, 11:50 Uhr."""
import base64
import io
import uuid
import zipfile
from datetime import timedelta

import pytest

from app.deps import get_now
from app.main import app
from app.services import note_images
from tests.conftest import NOW

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 50


def put(api, data: bytes = PNG, image_id: str | None = None):
    image_id = image_id or str(uuid.uuid4())
    return image_id, api.client.put(f"/note-images/{image_id}", content=data)


def upload(api, data: bytes = PNG) -> str:
    image_id, r = put(api, data)
    assert r.status_code == 204, r.text
    return image_id


def ref(image_id: str, alt: str = "") -> str:
    return f"![{alt}](planova:{image_id})"


def note(api, content: str, **body) -> str:
    r = api.client.post("/notes", json={"title": "Skizzen", "content": content, **body})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def write(api, note_id: str, content: str) -> None:
    assert api.client.patch(f"/notes/{note_id}", json={"content": content}).status_code == 200


def there(api, image_id: str) -> bool:
    return api.client.get(f"/note-images/{image_id}").status_code == 200


def later(**delta) -> None:
    app.dependency_overrides[get_now] = lambda: NOW + timedelta(**delta)


@pytest.mark.parametrize(("data", "mime"), [
    (PNG, "image/png"), (b"\xff\xd8\xff\xe0abc", "image/jpeg"), (b"RIFF1234WEBPVP8 ", "image/webp"), (b"GIF89a123", "image/gif"),
])
def test_upload_and_load(api, data, mime):
    r = api.client.get(f"/note-images/{upload(api, data)}")
    assert (r.content, r.headers["content-type"]) == (data, mime)
    assert r.headers["x-content-type-options"] == "nosniff" and "private" in r.headers["cache-control"]


@pytest.mark.parametrize("data", [b"", b"Hallo", b"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>", b"%PDF-1.7"])
def test_only_images(api, data):
    image_id, r = put(api, data)
    assert r.status_code == 422 and not there(api, image_id)


def test_too_large(api):
    image_id, r = put(api, PNG + b"x" * 5_000_000)
    assert r.status_code == 413 and "zu groß" in r.json()["detail"]
    assert not there(api, image_id)


def test_repeating_an_upload_is_fine(api):
    image_id = upload(api)
    assert put(api, image_id=image_id)[1].status_code == 204


def test_other_account_cannot_see_or_replace(api):
    image_id = upload(api)
    api.as_user(api.user_b)
    assert not there(api, image_id)
    assert put(api, PNG + b"b", image_id)[1].status_code == 422
    note(api, ref(image_id))
    assert there(api.as_user(api.user_a), image_id)


def test_removed_image_survives_undo_for_a_week(api):
    image_id = upload(api)
    n = note(api, ref(image_id))
    write(api, n, "weg")
    later(days=6)
    upload(api)
    write(api, n, ref(image_id))                          # Rückgängig
    later(days=30)
    upload(api)
    assert there(api, image_id)
    write(api, n, "endgültig weg")
    later(days=38)
    upload(api)
    assert not there(api, image_id)


def test_upload_after_the_text_was_saved(api):
    image_id = str(uuid.uuid4())
    note(api, ref(image_id))
    put(api, image_id=image_id)
    later(days=8)
    upload(api)
    assert there(api, image_id)


def test_never_used_image_is_cleaned_up(api):
    image_id = upload(api)
    later(days=8)
    upload(api)
    assert not there(api, image_id)


def test_deleting_a_note_deletes_its_images_unless_shared(api):
    alone, shared = upload(api), upload(api)
    first = note(api, f"{ref(alone)}\n\n{ref(shared)}")
    second = note(api, ref(shared))
    assert api.client.delete(f"/notes/{first}").status_code == 204
    assert not there(api, alone) and there(api, shared)
    api.client.delete(f"/notes/{second}")
    assert not there(api, shared)


def test_image_moved_to_another_note_stays(api):
    image_id = upload(api)
    first = note(api, ref(image_id))
    note(api, ref(image_id))
    write(api, first, "")
    later(days=8)
    upload(api)
    assert there(api, image_id)


def test_storage_limit_frees_unused_first(api, monkeypatch):
    monkeypatch.setattr(note_images, "MAX_TOTAL", len(PNG) * 2)
    unused, used = upload(api), upload(api)
    note(api, ref(used))
    assert put(api)[1].status_code == 422
    later(hours=2)
    upload(api)
    assert there(api, used) and not there(api, unused)


def test_excerpt_and_search_ignore_the_id(api):
    image_id = upload(api)
    note(api, ref(image_id))
    note(api, f"Text\n\n{ref(image_id, 'Skizze vom Baum')}")
    assert {i["excerpt"] for i in api.client.get("/notes").json()["items"]} == {"Bild", "Text Skizze vom Baum"}
    for q, hits in ((image_id[:8], 0), ("planova:", 0), ("Baum", 1)):
        assert len(api.client.get("/notes", params={"q": q}).json()["items"]) == hits, q
        assert api.client.get("/search", params={"q": q}).json()["total"] == hits, q
    snippet = api.client.get("/search", params={"q": "Baum"}).json()["groups"][0]["hits"][0]["snippet"]
    assert snippet == "Text Skizze vom Baum"


def test_export_contains_images(api):
    image_id = upload(api)
    note(api, ref(image_id))
    [image] = api.client.get("/me/export").json()["note_images"]
    assert image["id"] == image_id and base64.b64decode(image["data_base64"]) == PNG
    r = api.client.get("/me/export", params={"format": "csv"})
    with zipfile.ZipFile(io.BytesIO(r.content)) as archive:
        assert archive.read(f"bilder/{image_id}.png") == PNG
