"""The firm the engine works for: name, reviewers, sign-off line, channels (docs/prd/general-product.md)."""
import json
import os
from dataclasses import dataclass
from pathlib import Path

SAMPLE = Path(__file__).resolve().parent.parent / "samples" / "keane-keith" / "firm.json"
SCHEMA_VERSION = 1


@dataclass(frozen=True)
class Person:
    id: str
    name: str
    role: str  # "reviewer" or "preparer"


@dataclass(frozen=True)
class Firm:
    id: str
    name: str
    reviewers: tuple[Person, ...]
    sign_off: str
    timezone: str
    channels: tuple[str, ...]
    sample: bool = False

    def by_role(self, role: str) -> Person:
        return next(p for p in self.reviewers if p.role == role)


def load_firm(path: str | Path | None = None) -> Firm:
    """Read firm.json from `path`, else $COUNTERSIGN_FIRM, else the sample firm."""
    p = Path(path or os.environ.get("COUNTERSIGN_FIRM") or SAMPLE)
    raw = json.loads(p.read_text(encoding="utf-8"))
    if raw.get("schemaVersion") != SCHEMA_VERSION:
        raise ValueError(f"{p}: schemaVersion {raw.get('schemaVersion')!r}, expected {SCHEMA_VERSION}")
    return Firm(
        id=raw["id"], name=raw["name"],
        reviewers=tuple(Person(r["id"], r["name"], r["role"]) for r in raw["reviewers"]),
        sign_off=raw["signOff"], timezone=raw["timezone"],
        channels=tuple(raw.get("channels", [])), sample=bool(raw.get("sample", False)),
    )
