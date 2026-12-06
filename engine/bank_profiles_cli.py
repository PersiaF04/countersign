"""python -m engine.bank_profiles_cli: the engine half of POST /api/uploads/inspect and POST /api/bank-profiles (#457,
shapes in docs/api.md). `--firm-dir` is the caller's firm's own profile folder; the route names it from the session.

  inspect --file F [--firm-dir D] [--name=N] prints {profile, origin, rows} or {unknown: true, headers, sample_rows}
  save --firm-dir D --profile=JSON  validates and writes D/<id>.json, prints {profile, origin: "firm"}

Exit 0 prints the response; exit 2 prints {"error"} for a refused request; exit 3 {"error"} for a built-in id."""
import argparse
import json
import sys
from pathlib import Path

from engine.bank_profiles import UnknownLayout, candidates, detect_file, load_profiles, parse, validate_profile


def inspect(file: Path, firm_dir: Path | None, name: str | None = None) -> dict:
    builtin = load_profiles()
    own = load_profiles(firm_dir) if firm_dir and firm_dir.is_dir() else []
    fits = candidates(file, own + builtin)  # a firm's saved correction comes first among equals
    if not fits:
        try:
            detect_file(file, [])
        except UnknownLayout as e:
            return e.to_json()
    errors = []
    for profile in fits:  # the first that parses; a mapping whose header fits but whose rows don't gives way
        try:
            rows = parse(file, profile, name=name or file.name)
        except ValueError as e:
            errors.append(e)
            continue
        return {"profile": profile, "origin": "firm" if any(profile is p for p in own) else "builtin", "rows": len(rows)}
    raise errors[0]


def save(firm_dir: Path, profile) -> dict:
    validate_profile(profile, {p["id"] for p in load_profiles()})
    firm_dir.mkdir(parents=True, exist_ok=True)
    (firm_dir / f"{profile['id']}.json").write_text(json.dumps(profile, indent=1), encoding="utf-8")
    return {"profile": profile, "origin": "firm"}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m engine.bank_profiles_cli")
    ap.add_argument("command", choices=["inspect", "save"])
    ap.add_argument("--file", type=Path)
    ap.add_argument("--firm-dir", type=Path)
    ap.add_argument("--profile")
    ap.add_argument("--name")
    a = ap.parse_args(argv)
    try:
        if a.command == "inspect":
            out = inspect(a.file, a.firm_dir, a.name)
        else:
            try:
                profile = json.loads(a.profile or "")
            except json.JSONDecodeError:
                raise ValueError("profile: not JSON") from None
            if a.firm_dir is None:
                raise ValueError("--firm-dir required")
            out = save(a.firm_dir, profile)
    except (ValueError, UnicodeDecodeError) as e:
        print(json.dumps({"error": str(e)}))
        return 3 if str(e) == "id: is a built-in profile's" else 2
    print(json.dumps(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
