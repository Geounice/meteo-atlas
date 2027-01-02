"""Lecture bornée des bulletins. Aucun état ne doit provenir d'un fichier partiel."""
from http.client import IncompleteRead
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def read_url(url, mime, *, limit=4_000_000, timeout=20):
    request = Request(url, headers={"User-Agent": "MeteoAtlas (+https://geounice.github.io/meteo-atlas/)"})
    for attempt in range(2):
        try:
            with urlopen(request, timeout=timeout) as response:
                if response.status != 200 or response.url != url or response.headers.get_content_type() != mime:
                    raise ValueError(f"Source inattendue (HTTP {response.status}, {response.headers.get_content_type()})")
                body = response.read(limit + 1)
                declared = response.headers.get("Content-Length")
                if not body or len(body) > limit or (declared and len(body) != int(declared)):
                    raise ValueError("Bulletin tronqué ou de taille invalide")
                print(f"{url} HTTP 200, {len(body)} octets", file=sys.stderr)
                return body
        except HTTPError as exc:
            print(f"{url} HTTP {exc.code}", file=sys.stderr)
            # Un seul réessai, sans devancer le délai demandé par la station.
            delay = (exc.headers or {}).get("Retry-After", "2")
            if attempt or exc.code not in (429, 502, 503, 504) or not delay.isdecimal() or int(delay) > 5:
                raise
            time.sleep(int(delay))
        except IncompleteRead as exc:
            raise ValueError("Bulletin tronqué") from exc
