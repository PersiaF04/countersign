"""Bank CSV import for any layout via column mappings saved per bank as JSON in engine/bank_profiles/ (PRD Phase 2.6).
Profile: {id, match: [identifying headers], date: {column, format}, amount: {column} (signed, '(1.00)' or '1.00 DR')
or {debit, credit}, description, type?, balance?, skip_rows, encoding, decimal, footers?}. `footers` lists the bank's own
summary-row labels (e.g. "Grand Total"), matched like FOOTERS and added to them. Rows match engine.bank's shape."""
import csv
import hashlib
import io
import json
import re
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

PROFILES_DIR = Path(__file__).resolve().parent / "bank_profiles"
FOOTERS = ("total", "closing", "opening", "balance", "summary", "end of")  # date-cell labels of summary rows


class UnknownLayout(ValueError):
    """No saved mapping fits these headers; `headers` lets the UI ask the user to map the columns."""

    def __init__(self, headers: list[str], sample_rows: list[list[str]] | None = None):
        self.headers, self.sample_rows = headers, sample_rows or []
        super().__init__(f"unknown bank CSV layout; headers: {headers}. Save a column mapping for this bank.")

    def to_json(self) -> dict:
        """The shape POST /api/uploads/inspect answers with (docs/api.md)."""
        return {"unknown": True, "headers": self.headers, "sample_rows": self.sample_rows}


SAMPLE_ROWS = 5
MAX_SKIP = 20
PROFILE_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
_KEYS = {"id", "match", "date", "amount", "description", "type", "balance", "skip_rows", "encoding", "decimal", "footers"}


def validate_profile(p, builtin_ids=()) -> dict:
    """A reviewer's mapping checked against the profile schema (docs/api.md); raises ValueError naming the field."""
    def need(ok, field, why):
        if not ok:
            raise ValueError(f"{field}: {why}")
    need(isinstance(p, dict), "profile", "must be an object")
    need(not (extra := sorted(set(p) - _KEYS)), "profile", f"unknown keys {extra}")
    need(isinstance(p.get("id"), str) and PROFILE_ID.fullmatch(p["id"]), "id", "lowercase letters, digits and -")
    need(p["id"] not in builtin_ids, "id", "is a built-in profile's")
    m = p.get("match")
    need(isinstance(m, list) and 0 < len(m) <= 40 and all(isinstance(c, str) and c.strip() for c in m)
         and len(set(m)) == len(m), "match", "1 to 40 distinct header names")
    need(all(c == c.strip() for c in m), "match", "header names have no spaces at either end")
    d, a = p.get("date"), p.get("amount")
    need(isinstance(d, dict) and set(d) == {"column", "format"}, "date", "needs column and format")
    need(isinstance(d["format"], str) and "%d" in d["format"] and any(f in d["format"] for f in ("%m", "%b", "%B"))
         and any(f in d["format"] for f in ("%Y", "%y")), "date.format", "needs a day, month and year")
    need(_parses(d["format"]), "date.format", "must read back a date it writes (no repeated directives)")
    need(isinstance(a, dict) and set(a) in ({"column"}, {"debit", "credit"}), "amount", "needs column, or debit and credit")
    named = {"date.column": d["column"], "description": p.get("description"),
             **{f"amount.{k}": v for k, v in a.items()}, **{k: p[k] for k in ("type", "balance") if k in p}}
    for field, col in named.items():
        need(isinstance(col, str) and col in m, field, "must be one of the match columns")
    need(p.get("skip_rows", 0) in range(MAX_SKIP + 1) and type(p.get("skip_rows", 0)) is int, "skip_rows", "0 to 20")
    need(p.get("encoding", "utf-8") in ("utf-8", "cp1252"), "encoding", "utf-8 or cp1252")
    need(p.get("decimal", ".") in (".", ","), "decimal", ". or ,")
    f = p.get("footers", [])
    need(isinstance(f, list) and len(f) <= 10 and all(isinstance(x, str) for x in f), "footers", "at most 10 labels")
    return p


def _parses(fmt: str) -> bool:
    """A date format is usable only if a date written with it reads back as the same date."""
    day = datetime(2026, 1, 31, tzinfo=timezone.utc)  # aware, so %z and %Z write something to read back
    try:
        # strip() as the upload parser does to every date cell, so a format needing outer spaces fails here too
        return datetime.strptime(day.strftime(fmt).strip(), fmt).date() == day.date()
    except (ValueError, re.error):  # a repeated directive raises re.error inside strptime
        return False


def load_profiles(folder: Path = PROFILES_DIR) -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(Path(folder).glob("*.json"))]


def detect(header, profiles: list[dict] | None = None) -> dict | None:
    """The profile whose `match` columns all appear in `header`; the most specific wins."""
    cols = {c.strip() for c in header}
    fits = [p for p in (load_profiles() if profiles is None else profiles) if set(p["match"]) <= cols]
    return max(fits, key=lambda p: len(p["match"]), default=None)


def _text(path: Path, encoding: str, errors: str = "strict") -> str:
    data = Path(path).read_bytes()
    return data.removeprefix(b"\xef\xbb\xbf").decode("utf-8" if data[:3] == b"\xef\xbb\xbf" else encoding, errors)


def candidates(path, profiles: list[dict] | None = None) -> list[dict]:
    """Every profile whose header fits, read with that profile's own encoding as parse() reads it; most specific first,
    and in the given order among equals, so callers list the preferred (a firm's saved mappings) first."""
    profiles = load_profiles() if profiles is None else profiles
    heads: dict[str, list[str]] = {}
    for enc in {p.get("encoding", "utf-8") for p in profiles}:  # through the deepest header a profile may name
        heads[enc] = _text(path, enc, "replace").splitlines()[:MAX_SKIP + 1]
    fits = [p for p in profiles if (n := p.get("skip_rows", 0)) < len(lines := heads[p.get("encoding", "utf-8")])
            and detect(next(csv.reader([lines[n]]), []), [p])]
    return sorted(fits, key=lambda p: -len(p["match"]))


def detect_file(path, profiles: list[dict] | None = None) -> dict:
    """Find the profile for a file by its header line, at the profile's skip_rows; raises UnknownLayout."""
    if fits := candidates(path, profiles):
        return fits[0]
    data = Path(path).read_bytes().removeprefix(b"\xef\xbb\xbf")
    try:  # the preview only: UTF-8 when it decodes, else Windows-1252
        lines = data.decode("utf-8").splitlines()[:MAX_SKIP + 1]
    except UnicodeDecodeError:
        lines = data.decode("cp1252", "replace").splitlines()[:MAX_SKIP + 1]
    body = [ln for ln in lines if ln.strip()]
    cells = [[c.strip() for c in r] for r in csv.reader(body[:SAMPLE_ROWS + 1])]
    raise UnknownLayout(cells[0] if cells else [], cells[1:])


def amount(text: str, decimal: str = ".") -> int:
    """Signed pence from '1,234.56', '£-12.34', '(12.34)', '12.34 DR' or '12.34 CR'; blank is 0."""
    t = (text or "").strip().replace("£", "").replace(" ", "").upper()
    sign = 1
    if t.endswith(("CR", "DR")):
        sign, t = (-1 if t.endswith("DR") else 1), t[:-2]
    if t.startswith("(") and t.endswith(")"):
        sign, t = -sign, t[1:-1]
    t = t.replace(".", "").replace(",", ".") if decimal == "," else t.replace(",", "")
    try:
        return sign * int((Decimal(t or "0") * 100).to_integral_value())
    except InvalidOperation:
        raise ValueError(f"not an amount: {text!r}") from None


def _date(text: str, fmt: str) -> str | None:
    try:
        return datetime.strptime(text.strip(), fmt).date().isoformat()
    except ValueError:
        return None


def parse(path, profile: dict | None = None, name: str | None = None) -> list[dict]:
    """Rows {date, type, description, out, in, balance, source}. A date cell that does not parse is an error unless
    blank or a FOOTERS or profile `footers` label ("Total (2 items)"); those summary rows are dropped only at the end of the file."""
    profile = profile or detect_file(path)
    dec, a = profile.get("decimal", "."), profile["amount"]
    lines = _text(path, profile.get("encoding", "utf-8")).splitlines()[profile.get("skip_rows", 0):]
    reader = csv.DictReader(io.StringIO("\n".join(lines)))
    if not detect([c or "" for c in reader.fieldnames or []], [profile]):
        raise UnknownLayout([c.strip() for c in reader.fieldnames or []])
    footers = FOOTERS + tuple(f.strip().lower() for f in profile.get("footers", []) if f.strip())
    rows, undated = [], []
    for rec in reader:
        rec = {(k or "").strip(): (v or "") for k, v in rec.items()}
        line = reader.line_num + profile.get("skip_rows", 0)
        cell = rec.get(profile["date"]["column"], "").strip()
        if (day := _date(cell, profile["date"]["format"])) is None and cell and not cell.lower().startswith(footers):
            raise ValueError(f"{name or path}: line {line} has a date {cell!r} not in {profile['date']['format']}")
        if day is None:
            undated.append(line)
            continue
        if undated:
            raise ValueError(f"{name or path}: line {undated[0]} has no valid date but dated rows follow it")
        if "column" in a:
            p = amount(rec[a["column"]], dec)
            out, inn = max(-p, 0), max(p, 0)
        else:
            out, inn = abs(amount(rec[a["debit"]], dec)), abs(amount(rec[a["credit"]], dec))
        rows.append({"date": day, "type": rec.get(profile.get("type") or "", ""),
                     "description": rec[profile["description"]], "out": out, "in": inn,
                     "balance": amount(rec[profile["balance"]], dec) if profile.get("balance") else None,
                     "source": {"file": name or str(path), "row": line}})
    return rows


def profile_version(path) -> str:
    """A bank_csv_any import's parser_version (#348): the mapping's id and a hash of it, so a corrected mapping re-parses."""
    p = detect_file(path)
    return f"{p['id']}:{hashlib.sha256(json.dumps(p, sort_keys=True).encode()).hexdigest()[:16]}"


def parse_bank_csv_any(path) -> list[tuple[dict, int, str]]:
    """Evidence parser: like evidence.parse_bank_csv but for any saved layout; excerpt is the raw CSV line."""
    profile = detect_file(path)
    lines = _text(path, profile.get("encoding", "utf-8")).splitlines()
    return [({k: v for k, v in r.items() if k != "source"}, r["source"]["row"], lines[r["source"]["row"] - 1])
            for r in parse(path, profile)]
