"""Lädt einen Kalender von einer Adresse, die jemand eingegeben hat.

Der Abruf läuft auf unserem Server. Ohne Prüfung könnte man ihn auf interne Adressen lenken (SSRF), etwa auf
Dienste, die nur von dort erreichbar sind. Deshalb sind nur öffentliche Adressen erlaubt, geprüft wird jede
Weiterleitung, und verbunden wird genau mit der geprüften IP (ein zweites Nachschlagen könnte anders ausgehen).
"""
import http.client
import ipaddress
import socket
import ssl
import threading
import time
from urllib.parse import quote, urljoin, urlsplit, urlunsplit

from app.services.ics import IcsError

MAX_BYTES = 5_000_000
CONNECT_SECONDS = 8
TOTAL_SECONDS = 20
MAX_REDIRECTS = 5
PORTS = {80, 443, 8080, 8443}
NAT64 = ipaddress.ip_network("64:ff9b::/96")

UNREACHABLE = "Die Adresse ist nicht erreichbar. Stimmt der Link?"


def clean_url(raw: str) -> str:
    """Prüft die Eingabe und vereinheitlicht sie (webcal:// → https://)."""
    raw = raw.strip()
    if "://" not in raw:
        raw = f"https://{raw}"
    try:
        parts = urlsplit(raw)
        scheme = {"webcal": "https", "webcals": "https"}.get(parts.scheme.lower(), parts.scheme.lower())
        host = (parts.hostname or "").encode("idna").decode()
        port = parts.port
    except ValueError:                                   # auch UnicodeError
        raise IcsError("Das ist kein gültiger Link") from None
    if scheme not in ("http", "https") or not host:
        raise IcsError("Das ist kein gültiger Link")
    if parts.username or parts.password:
        raise IcsError("Links mit Benutzername und Passwort werden nicht unterstützt")
    if port is not None and port not in PORTS:
        raise IcsError("Das ist kein gültiger Link")
    netloc = f"[{host}]" if ":" in host else host
    if port is not None:
        netloc += f":{port}"
    path = quote(parts.path or "/", safe="/%:@!$&'()*+,;=~-._")
    return urlunsplit((scheme, netloc, path, quote(parts.query, safe="/%:@!$&'()*+,;=~-._?"), ""))


def fetch_ics(url: str) -> str:
    deadline = time.monotonic() + TOTAL_SECONDS
    for _ in range(MAX_REDIRECTS + 1):
        url = clean_url(url)
        try:
            status, location, body = _request(url, deadline)
        except (OSError, http.client.HTTPException):     # auch Zeitüberschreitung und Zertifikatsfehler
            raise IcsError(UNREACHABLE) from None
        if status in (301, 302, 303, 307, 308) and location:
            url = urljoin(url, location)
            continue
        if status in (401, 403):
            raise IcsError("Der Kalender verlangt eine Anmeldung. Nimm den persönlichen Link zum Abonnieren.")
        if status in (404, 410):
            raise IcsError("Unter diesem Link gibt es keinen Kalender (mehr)")
        if status != 200:
            raise IcsError(f"Der andere Server meldet einen Fehler ({status})")
        text = decode(body)
        if text.lstrip("\ufeff \t\r\n")[:1] == "<":
            raise IcsError("Dieser Link führt zu einer Webseite, nicht zu einem Kalender. Nimm den Link zum Abonnieren.")
        return text
    raise IcsError("Der Link leitet zu oft weiter")


def decode(body: bytes) -> str:
    try:
        return body.decode("utf-8-sig")
    except UnicodeDecodeError:
        return body.decode("cp1252", errors="replace")


def is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address)
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        elif ip in NAT64:
            return False
    return ip.is_global and not ip.is_multicast


def _resolve(host: str, port: int) -> str:
    addresses = [info[4][0] for info in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]
    if not addresses or not all(is_public(a) for a in addresses):
        raise OSError("nicht erlaubt")
    # IPv4 zuerst: Viele Server haben selbst kein IPv6
    return min(addresses, key=lambda a: ":" in a)


def _request(url: str, deadline: float) -> tuple[int, str | None, bytes]:
    parts = urlsplit(url)
    secure = parts.scheme == "https"
    port = parts.port or (443 if secure else 80)
    sock = socket.create_connection((_resolve(parts.hostname, port), port), timeout=CONNECT_SECONDS)
    # Ein Server, der nur tröpfelt, unterläuft das Zeitlimit je Lesevorgang: nach Ablauf hart trennen
    guard = threading.Timer(max(0.1, deadline - time.monotonic()), _cut, (sock,))
    guard.daemon = True
    guard.start()
    try:
        if secure:
            sock = ssl.create_default_context().wrap_socket(sock, server_hostname=parts.hostname)
        conn = http.client.HTTPConnection(parts.hostname, port)
        conn.sock = sock                                 # schon verbunden, kein zweites Nachschlagen
        target = parts.path + (f"?{parts.query}" if parts.query else "")
        conn.request("GET", target, headers={
            "Host": parts.netloc, "Accept": "text/calendar, */*;q=0.5", "Accept-Encoding": "identity",
            "User-Agent": "calendar-sync/1.0", "Connection": "close",
        })
        response = conn.getresponse()
        if response.status != 200:
            return response.status, response.getheader("Location"), b""
        body = bytearray()
        while chunk := response.read(65_536):
            body += chunk
            if len(body) > MAX_BYTES:
                raise IcsError("Der Kalender ist zu groß (höchstens 5 MB)")
        if time.monotonic() >= deadline:                 # getrennt: Der Rest könnte fehlen
            raise TimeoutError
        return 200, None, bytes(body)
    finally:
        guard.cancel()
        sock.close()


def _cut(sock: socket.socket) -> None:
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass
