"""Tests für das Lesen von .ics-Dateien und das Laden von Links (ohne Datenbank)."""
import threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from app.services import ics_fetch
from app.services.ics import IcsError, parse_ics
from app.services.ics_fetch import clean_url, fetch_ics, is_public
from tests.conftest import NOW, VIENNA


def cal(*events: str, head: str = "") -> str:
    body = "".join(f"BEGIN:VEVENT\n{e.strip()}\nEND:VEVENT\n" for e in events)
    return f"BEGIN:VCALENDAR\nVERSION:2.0\n{head}{body}END:VCALENDAR\n".replace("\n", "\r\n")


def read(*events: str, head: str = ""):
    return parse_ics(cal(*events, head=head), VIENNA, NOW).events


def when(events) -> list[str]:
    return [e.starts_at.astimezone(VIENNA).strftime("%d.%m. %H:%M") for e in events]


# ---------- Einzelne Termine ----------

def test_reads_text_and_times():
    [e] = read(
        "UID:1\nDTSTART;TZID=Europe/Vienna:20261207T100000\nDTEND;TZID=Europe/Vienna:20261207T113000\n"
        "SUMMARY:VO Daten\n banksysteme\\, Teil 1\nLOCATION:HS 3\nDESCRIPTION:Zeile 1\\nZeile 2\n"
        "BEGIN:VALARM\nDESCRIPTION:Wecker\nEND:VALARM"
    )
    assert (e.title, e.location, e.description) == ("VO Datenbanksysteme, Teil 1", "HS 3", "Zeile 1\nZeile 2")
    assert when([e]) == ["07.12. 10:00"] and (e.ends_at - e.starts_at).seconds == 5400


@pytest.mark.parametrize("start", [
    "DTSTART:20261207T090000Z",
    "DTSTART:20261207T100000",                                              # ohne Zeitzone: die aus dem Profil
    "DTSTART;TZID=W. Europe Standard Time:20261207T100000",
    'DTSTART;TZID="/citadel.org/20250101_1/Europe/Vienna":20261207T100000',
    "DTSTART;TZID=America/New_York:20261207T040000",
    "DTSTART;TZID=Uni-Zeit:20261207T100000",
])
def test_time_zones(start):
    assert when(read(f"UID:1\n{start}\nSUMMARY:x")) == ["07.12. 10:00"]


def test_own_zone_name_with_location():
    head = "BEGIN:VTIMEZONE\nTZID:Zone 1\nX-LIC-LOCATION:America/New_York\nEND:VTIMEZONE\n"
    assert when(read("UID:1\nDTSTART;TZID=Zone 1:20261207T040000\nSUMMARY:x", head=head)) == ["07.12. 10:00"]


def test_all_day_end_is_last_day():
    one, more = read(
        "UID:1\nDTSTART;VALUE=DATE:20261208\nDTEND;VALUE=DATE:20261209\nSUMMARY:Feiertag",
        "UID:2\nDTSTART;VALUE=DATE:20261224\nDTEND;VALUE=DATE:20270107\nSUMMARY:Ferien",
    )
    assert one.all_day and one.ends_at is None
    assert more.ends_at.astimezone(VIENNA) == datetime(2027, 1, 6, tzinfo=VIENNA)


def test_duration_and_broken_entries():
    events = read(
        "UID:1\nDTSTART:20261207T090000Z\nDURATION:PT1H30M\nSUMMARY:ok",
        "UID:2\nDTSTART:morgen\nSUMMARY:kaputt",
        "UID:3\nSUMMARY:ohne Beginn",
        "UID:4\nDTSTART:20261207T090000Z\nSTATUS:CANCELLED\nSUMMARY:abgesagt",
    )
    assert [e.title for e in events] == ["ok"] and (events[0].ends_at - events[0].starts_at).seconds == 5400


def test_same_uid_twice_keeps_both():
    events = read("UID:1\nDTSTART:20261207T090000Z\nSUMMARY:a", "UID:1\nDTSTART:20261214T090000Z\nSUMMARY:a")
    assert len({e.uid for e in events}) == 2


def test_only_near_events():
    assert read("UID:1\nDTSTART:20240101T090000Z\nSUMMARY:alt", "UID:2\nDTSTART:20290101T090000Z\nSUMMARY:fern") == []


# ---------- Serien ----------

WEEKLY = "UID:s\nDTSTART;TZID=Europe/Vienna:20261005T100000\nDTEND;TZID=Europe/Vienna:20261005T113000\nSUMMARY:VO\n"


def test_series_keeps_wall_time_and_until():
    events = read(WEEKLY + "RRULE:FREQ=WEEKLY;UNTIL=20261102T090000Z")
    assert when(events) == ["05.10. 10:00", "12.10. 10:00", "19.10. 10:00", "26.10. 10:00", "02.11. 10:00"]


def test_series_with_exceptions():
    events = read(
        WEEKLY + "RRULE:FREQ=WEEKLY;COUNT=5\nEXDATE;TZID=Europe/Vienna:20261012T100000\nEXDATE;VALUE=DATE:20261102",
        "UID:s\nRECURRENCE-ID;TZID=Europe/Vienna:20261019T100000\nDTSTART;TZID=Europe/Vienna:20261020T140000\nSUMMARY:VO verschoben",
        "UID:s\nRECURRENCE-ID:20261026T090000Z\nDTSTART;TZID=Europe/Vienna:20261026T100000\nSTATUS:CANCELLED\nSUMMARY:VO",
    )
    assert when(events) == ["05.10. 10:00", "20.10. 14:00"]


def test_extra_dates():
    assert when(read(WEEKLY + "RDATE;TZID=Europe/Vienna:20261008T120000,20261009T120000")) == [
        "05.10. 10:00", "08.10. 12:00", "09.10. 12:00"]


def test_endless_series_stops():
    assert 60 < len(read(WEEKLY + "RRULE:FREQ=WEEKLY")) < 70


@pytest.mark.parametrize("rule", ["FREQ=SECONDLY", "FREQ=DAILY;INTERVAL=0", "FREQ=WEEKLY;BYDAY=XX", "Unsinn"])
def test_dangerous_or_broken_rules(rule):
    assert len(read(WEEKLY + f"RRULE:{rule}")) <= 1


def test_too_many_events():
    with pytest.raises(IcsError, match="mehr als"):
        read(*(f"UID:{n}\nDTSTART;VALUE=DATE:20260901\nRRULE:FREQ=DAILY\nSUMMARY:x" for n in range(15)))


@pytest.mark.parametrize("text", ["", "Hallo", "<!doctype html><title>Login</title>"])
def test_not_a_calendar(text):
    with pytest.raises(IcsError, match="kein Kalender"):
        parse_ics(text, VIENNA, NOW)


# ---------- Links ----------

@pytest.mark.parametrize(("raw", "clean"), [
    ("webcal://uni.example/cal.ics?token=a b", "https://uni.example/cal.ics?token=a%20b"),
    ("  uni.example/kalender ", "https://uni.example/kalender"),
    ("http://UNI.example:8080", "http://uni.example:8080/"),
    ("https://üni.example/ä%20b.ics", "https://xn--ni-wka.example/%C3%A4%20b.ics"),
])
def test_clean_url(raw, clean):
    assert clean_url(raw) == clean


@pytest.mark.parametrize("raw", [
    "", "file:///etc/passwd", "ftp://uni.example/x", "https://", "https://name:geheim@uni.example/x",
    "https://uni.example:22/", "https://uni.example:abc/", "https://[::1", "javascript:alert(1)",
])
def test_rejected_urls(raw):
    with pytest.raises(IcsError):
        clean_url(raw)


@pytest.mark.parametrize("address", [
    "127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1",
    "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::7f00:1",
])
def test_internal_addresses_are_blocked(address):
    assert not is_public(address)


def test_public_addresses():
    assert is_public("8.8.8.8") and is_public("2001:4860:4860::8888")


@pytest.mark.parametrize("url", ["http://127.0.0.1:8080/", "http://localhost/", "http://[::1]/", "http://2130706433/"])
def test_internal_links_are_not_loaded(url):
    with pytest.raises(IcsError, match="nicht erreichbar"):
        fetch_ics(url)


@pytest.fixture
def server(monkeypatch):
    """Echter kleiner Webserver; nur dafür ist 127.0.0.1 erlaubt."""
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            answers = {
                "/ok.ics": (200, {}, cal("UID:1\nDTSTART:20261207T090000Z\nSUMMARY:Übung").encode()),
                "/alt.ics": (200, {}, cal("UID:1\nDTSTART:20261207T090000Z\nSUMMARY:Übung").encode("cp1252")),
                "/weiter": (302, {"Location": "/ok.ics"}, b""),
                "/intern": (302, {"Location": "http://10.0.0.1/"}, b""),
                "/kreis": (302, {"Location": "/kreis"}, b""),
                "/login": (200, {}, b"<!doctype html><title>Login</title>"),
                "/privat": (401, {}, b""),
                "/gross": (200, {}, b"BEGIN:VCALENDAR" + b"x" * 5_000_001),
            }
            code, headers, body = answers.get(self.path, (404, {}, b""))
            self.send_response(code)
            for k, v in headers.items():
                self.send_header(k, v)
            self.end_headers()
            try:
                self.wfile.write(body)
            except OSError:
                pass

        def log_message(self, *args):
            pass

    httpd = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, args=(0.01,), daemon=True).start()
    monkeypatch.setattr(ics_fetch, "PORTS", {httpd.server_port})
    monkeypatch.setattr(ics_fetch, "is_public", lambda a: a == "127.0.0.1")
    yield f"http://127.0.0.1:{httpd.server_port}"
    httpd.shutdown()
    httpd.server_close()


@pytest.mark.parametrize("path", ["/ok.ics", "/alt.ics", "/weiter"])
def test_fetch(server, path):
    assert "SUMMARY:Übung" in fetch_ics(server + path)


@pytest.mark.parametrize(("path", "message"), [
    ("/intern", "nicht erreichbar|gültiger Link"), ("/kreis", "zu oft"), ("/login", "Webseite"),
    ("/privat", "Anmeldung"), ("/fehlt", "keinen Kalender"), ("/gross", "zu groß"),
])
def test_fetch_errors(server, path, message):
    with pytest.raises(IcsError, match=message):
        fetch_ics(server + path)
