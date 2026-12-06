"""Where the engine finds its data: one resolver for the pack and the sample firm (issue #204).

Set COUNTERSIGN_PACK to read the pack from another directory; source paths stay relative to it (and tag_sources ids it).
Client manifest evidence paths are relative to the firm root (the folder holding clients/); their `pack/...`
paths follow COUNTERSIGN_PACK too (see evidence_path).
"""
import hashlib
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def pack_root() -> Path:
    """The pack directory: $COUNTERSIGN_PACK if set, else the sample firm's pack."""
    env = os.environ.get("COUNTERSIGN_PACK")
    return Path(env).resolve() if env else sample_firm_root() / "pack"


def sample_firm_root() -> Path:
    """The sample firm: firm.json and clients/<id>/client.json."""
    return ROOT / "samples" / "keane-keith"


def manifest_rel(rel: str) -> str:
    """A manifest path's spelling normalised: `./pack/a.pdf` and `pack//a.pdf` are `pack/a.pdf` (#518).

    Only `.` segments, repeated slashes and backslashes go; `..` is kept, so `pack/../x.csv` still resolves beside
    the configured pack, and a trailing slash is kept, so `pack/` is still the pack root."""
    if os.path.isabs(rel):
        return rel
    raw = rel.replace("\\", "/").split("/")
    parts = [p for p in raw if p not in ("", ".")]
    if not parts:
        return "."
    return "/".join(parts) + ("/" if raw[-1] in ("", ".") else "")


def evidence_path(firm_root: Path, rel: str) -> Path:
    """A manifest evidence path: `pack/...` reads $COUNTERSIGN_PACK when set, anything else the firm folder."""
    rel = manifest_rel(rel)
    if rel.startswith("pack/") and os.environ.get("COUNTERSIGN_PACK"):
        return pack_root() / rel.removeprefix("pack/")
    return Path(firm_root) / rel


SAMPLE_PACK_ID = "keane-keith"


def pack_id(pack: Path | None = None) -> str:
    """The sample pack's id, or another pack's folder name and a short hash of its path (#297)."""
    p = Path(pack or pack_root()).resolve()
    sample = p == (sample_firm_root() / "pack").resolve()
    return SAMPLE_PACK_ID if sample else f"{p.name}-{hashlib.sha256(str(p).encode()).hexdigest()[:8]}"


def tag_sources(doc, pack: Path | None = None):
    """Stamp `pack` on every source ({file} or {file_id}) of an output from another pack; the sample's is unchanged."""
    if not isinstance(doc, (list, dict)) or (pid := pack_id(pack)) == SAMPLE_PACK_ID:
        return doc
    if isinstance(doc, list):
        return [tag_sources(v, pack) for v in doc]
    out = {k: tag_sources(v, pack) for k, v in doc.items()}
    return {**out, "pack": pid} if isinstance(doc.get("file") or doc.get("file_id"), str) else out


PACK = pack_root()


def sample_client_dir(client_id: str = "larkhall") -> Path:
    """A sample firm client's folder, holding its client.json."""
    return sample_firm_root() / "clients" / client_id


def client_paths(client_dir) -> dict:
    """A client's manifest paths as the pack readers take them (#396, #484): pack-relative when the file is in the
    pack (sources cite it as before), else absolute. `evidence` maps each parser to its paths in manifest order;
    `files` is the manifest's `files` (role -> path or list of paths) for inputs no evidence parser reads."""
    from engine.run import load_manifest
    m, firm = load_manifest(client_dir), Path(client_dir).resolve().parents[1]

    def rel(p: str) -> str:
        p = manifest_rel(p)  # the same spelling evidence_path reads (#518)
        at, inpack = evidence_path(firm, p).resolve(), p.removeprefix("pack/")
        return inpack if p.startswith("pack/") and at == (PACK / inpack).resolve() else at.as_posix()
    evidence = {}
    for e in m.get("evidence", []):
        evidence.setdefault(e["parser"], []).append(rel(e["path"]))
    files = {k: [rel(p) for p in v] if isinstance(v, list) else rel(v) for k, v in m.get("files", {}).items()}
    return {"manifest": m, "evidence": evidence, "files": files}
