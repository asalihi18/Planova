"""Liest iCalendar-Dateien (.ics, RFC 5545) und fächert Serien in einzelne Termine auf.

Der Text kommt von fremden Servern. Darum gibt es Grenzen für Anzahl und Rechenzeit, und ein kaputter
Eintrag verhindert nicht, dass die übrigen gelesen werden.
"""
import hashlib
import re
import time as clock
import warnings
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.rrule import rrulestr

PAST = timedelta(days=180)          # so weit zurück und voraus werden Termine übernommen
FUTURE = timedelta(days=400)
MAX_EVENTS = 5000
MAX_SECONDS = 5.0

# Outlook und Exchange schreiben Windows-Namen statt „Europe/Vienna“
WINDOWS_ZONES = {
    "W. Europe Standard Time": "Europe/Berlin",
    "Central Europe Standard Time": "Europe/Budapest",
    "Central European Standard Time": "Europe/Warsaw",
    "Romance Standard Time": "Europe/Paris",
    "GMT Standard Time": "Europe/London",
    "Greenwich Standard Time": "Atlantic/Reykjavik",
    "E. Europe Standard Time": "Europe/Chisinau",
    "FLE Standard Time": "Europe/Kyiv",
    "GTB Standard Time": "Europe/Bucharest",
    "Turkey Standard Time": "Europe/Istanbul",
    "Eastern Standard Time": "America/New_York",
    "Central Standard Time": "America/Chicago",
    "Mountain Standard Time": "America/Denver",
    "Pacific Standard Time": "America/Los_Angeles",
    "Coordinated Universal Time": "UTC",
}


class IcsError(Exception):
    """Die Datei lässt sich nicht verwenden; der Text ist für die Oberfläche gedacht."""


@dataclass(frozen=True)
class IcsEvent:
    uid: str                         # eindeutig je Vorkommen
    title: str
    description: str | None
    location: str | None
    starts_at: datetime              # UTC
    ends_at: datetime | None
    all_day: bool                    # dann ist ends_at der letzte Tag, leer bei nur einem Tag


@dataclass(frozen=True)
class IcsCalendar:
    name: str | None
    events: list[IcsEvent]


@dataclass
class _Prop:
    value: str
    params: dict[str, str] = field(default_factory=dict)


Component = dict[str, list[_Prop]]


def parse_ics(text: str, zone: ZoneInfo, now: datetime) -> IcsCalendar:
    """Alle Termine rund um `now`. `zone` gilt für Zeiten ohne Zeitzone und für ganze Tage."""
    text = text.lstrip("\ufeff \t\r\n").replace("\x00", "")
    if not text[:15].upper().startswith("BEGIN:VCALENDAR"):
        raise IcsError("Das ist kein Kalender im iCal-Format (.ics)")
    calendar, components, zone_names = _components(text)
    expanded = _Reader(zone, zone_names, now).read(components)
    name = _text(calendar, "X-WR-CALNAME") or _text(calendar, "NAME")
    return IcsCalendar(name=name[:80] if name else None, events=expanded)


# ---------- Zeilen und Abschnitte ----------

def _lines(text: str) -> Iterator[str]:
    """Lange Zeilen sind umbrochen: Die Fortsetzung beginnt mit einem Leerzeichen."""
    parts: list[str] = []
    for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if line[:1] in (" ", "\t"):
            parts.append(line[1:])
            continue
        if parts:
            yield "".join(parts)
        parts = [line]
    yield "".join(parts)


def _split(text: str, sep: str) -> list[str]:
    """Teilt nur außerhalb von Anführungszeichen."""
    parts, start, quoted = [], 0, False
    for i, char in enumerate(text):
        if char == '"':
            quoted = not quoted
        elif char == sep and not quoted:
            parts.append(text[start:i])
            start = i + 1
    return [*parts, text[start:]]


def _property(line: str) -> tuple[str, _Prop] | None:
    """`DTSTART;TZID=Europe/Vienna:20261005T100000` → Name, Parameter, Wert"""
    quoted = False
    for i, char in enumerate(line):
        if char == '"':
            quoted = not quoted
        elif char == ":" and not quoted:
            name, *params = _split(line[:i], ";")
            pairs = (p.partition("=") for p in params)
            return name.strip().upper(), _Prop(line[i + 1:], {k.upper(): v.strip('"') for k, _, v in pairs})
    return None


def _components(text: str) -> tuple[Component, list[Component], dict[str, str]]:
    """Kopfdaten, alle VEVENTs und die Zeitzonen, die sich unter eigenem Namen vorstellen."""
    calendar: Component = {}
    events: list[Component] = []
    zones: dict[str, str] = {}
    stack: list[tuple[str, Component]] = []
    for line in _lines(text):
        prop = _property(line)
        if prop is None:
            continue
        name, value = prop
        if name == "BEGIN":
            kind = value.value.strip().upper()
            stack.append((kind, calendar if kind == "VCALENDAR" else {}))
        elif name == "END":
            if not stack:
                continue
            kind, done = stack.pop()
            if kind == "VEVENT":
                events.append(done)
            elif kind == "VTIMEZONE" and "TZID" in done and "X-LIC-LOCATION" in done:
                zones[done["TZID"][0].value.strip()] = done["X-LIC-LOCATION"][0].value.strip()
        elif stack:
            stack[-1][1].setdefault(name, []).append(value)
    return calendar, events, zones


def _text(component: Component, name: str) -> str | None:
    if name not in component:
        return None
    value = re.sub(r"\\(.)", lambda m: "\n" if m[1] in "nN" else m[1], component[name][0].value, flags=re.S)
    return value.strip() or None


# ---------- Termine ----------

class _Reader:
    def __init__(self, zone: ZoneInfo, zone_names: dict[str, str], now: datetime):
        self.zone = zone
        self.zone_names = zone_names
        self.zones: dict[str, ZoneInfo] = {}
        self.window = (now - PAST, now + FUTURE)
        self.deadline = clock.monotonic() + MAX_SECONDS

    def read(self, components: list[Component]) -> list[IcsEvent]:
        # Einzelne Vorkommen einer Serie können verschoben oder abgesagt sein (RECURRENCE-ID)
        changed: dict[str, list[Component]] = {}
        for c in components:
            if "RECURRENCE-ID" in c and "UID" in c:
                changed.setdefault(c["UID"][0].value, []).append(c)
        uses = Counter(c["UID"][0].value for c in components if "UID" in c and "RECURRENCE-ID" not in c)

        result: dict[str, IcsEvent] = {}
        for c in components:
            if clock.monotonic() > self.deadline:
                raise IcsError("Der Kalender ist zu umfangreich")
            uid = c["UID"][0].value if "UID" in c else None
            try:
                if "RECURRENCE-ID" in c and uid is not None:
                    found = [self._changed(c, uid)]
                else:
                    series = "RRULE" in c or "RDATE" in c
                    exceptions = changed.get(uid, []) if uid is not None else []
                    # Manche Kalender vergeben dieselbe UID mehrfach
                    found = self._events(c, uid, exceptions, number=series or uses[uid] != 1)
            except (ValueError, OverflowError, KeyError):
                continue
            for event in found:
                if event is not None:
                    result[event.uid] = event
            if len(result) > MAX_EVENTS:
                raise IcsError(f"Der Kalender hat mehr als {MAX_EVENTS} Termine")
        return sorted(result.values(), key=lambda e: (e.starts_at, e.title))

    def _changed(self, c: Component, uid: str) -> IcsEvent | None:
        start, zone, all_day = self._moment(c["DTSTART"][0])
        original = self._naive(c["RECURRENCE-ID"][0], zone)
        return self._event(c, _key(uid, original), start, zone, all_day)

    def _events(self, c: Component, uid: str | None, exceptions: list[Component], number: bool) -> list[IcsEvent | None]:
        start, zone, all_day = self._moment(c["DTSTART"][0])
        if uid is None:
            uid = hashlib.sha256(f"{_text(c, 'SUMMARY')}|{start}".encode()).hexdigest()
        if "RRULE" not in c and "RDATE" not in c:
            return [self._event(c, _key(uid, start if number else None), start, zone, all_day)]

        skip = {self._naive(e["RECURRENCE-ID"][0], zone) for e in exceptions}
        skip_days: set[date] = set()
        for prop in c.get("EXDATE", []):
            for value in prop.value.split(","):
                moment = self._naive(replace(prop, value=value), zone)
                if len(value.strip()) == 8 and not all_day:
                    skip_days.add(moment.date())
                else:
                    skip.add(moment)
        return [
            self._event(c, _key(uid, day), day, zone, all_day)
            for day in self._occurrences(c, start, zone)
            if day not in skip and day.date() not in skip_days
        ]

    def _occurrences(self, c: Component, start: datetime, zone: ZoneInfo) -> list[datetime]:
        """Beginnzeiten in der Ortszeit der Serie: „jeden Montag 10:00“ bleibt auch im Sommer 10:00."""
        first, last = (d.astimezone(zone).replace(tzinfo=None) for d in self.window)
        first -= timedelta(days=31)                      # lange Termine, die ins Fenster hineinreichen
        days = {start}
        for prop in c.get("RDATE", []):
            if prop.params.get("VALUE", "").upper() != "PERIOD":
                days.update(self._naive(replace(prop, value=v), zone) for v in prop.value.split(","))
        if "RRULE" in c:
            for day in self._rule(c["RRULE"][0].value, start, zone, last):
                if day > last or len(days) > MAX_EVENTS or clock.monotonic() > self.deadline:
                    break
                if day >= first:
                    days.add(day)
        return sorted(days)

    def _rule(self, text: str, start: datetime, zone: ZoneInfo, last: datetime):
        parts = dict(p.strip().upper().split("=", 1) for p in text.strip().split(";") if "=" in p)
        until = last
        if value := parts.pop("UNTIL", None):
            until = min(last, self._naive(_Prop(value), zone))
            if len(value) == 8:
                until = datetime.combine(until.date(), time.max)
        count = int(parts.pop("COUNT", 0)) or None
        # Stunden- und Minutentakt kommt in Kalendern nicht vor, könnte aber endlos rechnen
        if parts.get("FREQ") not in ("DAILY", "WEEKLY", "MONTHLY", "YEARLY") or int(parts.get("INTERVAL", 1)) < 1:
            return []
        known = ("FREQ", "INTERVAL", "WKST", "BYDAY", "BYMONTHDAY", "BYYEARDAY", "BYWEEKNO", "BYMONTH", "BYSETPOS")
        rule = rrulestr(";".join(f"{k}={parts[k]}" for k in known if k in parts), dtstart=start)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")              # COUNT und UNTIL zusammen: hier Absicht
            return rule.replace(until=until, count=count)

    def _event(self, c: Component, uid: str, start: datetime, zone: ZoneInfo, all_day: bool) -> IcsEvent | None:
        if "STATUS" in c and c["STATUS"][0].value.strip().upper() == "CANCELLED":
            return None
        original, _, _ = self._moment(c["DTSTART"][0])
        length = None
        if "DTEND" in c:
            length = self._naive(c["DTEND"][0], zone) - original
        elif "DURATION" in c:
            length = _duration(c["DURATION"][0].value)
        if all_day:
            # Im Kalender endet ein ganzer Tag am Folgetag, in Planova am letzten Tag selbst
            length = length - timedelta(days=1) if length and length > timedelta(days=1) else None
            zone = self.zone
        starts_at = start.replace(tzinfo=zone).astimezone(UTC)
        ends_at = None
        if length is not None and length >= timedelta(0):
            ends_at = (start + length).replace(tzinfo=zone).astimezone(UTC)
            ends_at = max(ends_at, starts_at)
        if starts_at > self.window[1] or (ends_at or starts_at) < self.window[0]:
            return None
        description, location = _text(c, "DESCRIPTION"), _text(c, "LOCATION")
        return IcsEvent(
            uid=uid,
            title=" ".join((_text(c, "SUMMARY") or "Ohne Titel").split())[:200],
            description=description[:5000] if description else None,
            location=" ".join(location.split())[:200] if location else None,
            starts_at=starts_at, ends_at=ends_at, all_day=all_day,
        )

    # ---------- Zeiten ----------

    def _moment(self, prop: _Prop) -> tuple[datetime, ZoneInfo, bool]:
        """Ortszeit ohne Zeitzone, dazu die Zeitzone und ob es ein ganzer Tag ist."""
        value = prop.value.strip().upper()
        if len(value) == 8:
            return datetime.strptime(value, "%Y%m%d"), self.zone, True
        zone = ZoneInfo("UTC") if value.endswith("Z") else self._zone(prop.params.get("TZID"))
        return datetime.strptime(value.removesuffix("Z")[:15], "%Y%m%dT%H%M%S"), zone, False

    def _naive(self, prop: _Prop, zone: ZoneInfo) -> datetime:
        """Zeitpunkt in der Ortszeit von `zone`"""
        moment, own, all_day = self._moment(prop)
        if all_day or own == zone:
            return moment
        return moment.replace(tzinfo=own).astimezone(zone).replace(tzinfo=None)

    def _zone(self, tzid: str | None) -> ZoneInfo:
        if not tzid:
            return self.zone
        if tzid not in self.zones:
            # Auch „/citadel.org/20250101_1/Europe/Vienna“ kommt vor
            tail = "/".join(tzid.split("/")[-2:])
            names = (tzid, WINDOWS_ZONES.get(tzid), self.zone_names.get(tzid), tail)
            self.zones[tzid] = next((z for n in names if n and (z := _find_zone(n))), self.zone)
        return self.zones[tzid]


def _find_zone(name: str) -> ZoneInfo | None:
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, OSError):
        return None


def _key(uid: str, start: datetime | None) -> str:
    key = uid.strip() if start is None else f"{uid.strip()}|{start:%Y%m%dT%H%M%S}"
    return key if len(key) <= 255 else hashlib.sha256(key.encode()).hexdigest()


def _duration(value: str) -> timedelta | None:
    m = re.fullmatch(r"\+?P(?:(\d{1,4})W)?(?:(\d{1,4})D)?(?:T(?:(\d{1,5})H)?(?:(\d{1,6})M)?(?:(\d{1,7})S)?)?", value.strip().upper())
    if m is None:
        return None
    weeks, days, hours, minutes, seconds = (int(x or 0) for x in m.groups())
    return timedelta(weeks=weeks, days=days, hours=hours, minutes=minutes, seconds=seconds)
