"""Where the engine finds its data: one resolver for the pack and the sample firm (issue #204).

Set COUNTERSIGN_PACK to read the pack from another directory; source paths stay relative to it, and outputs from
that pack stamp its id on every source (tag_sources) so the web links only the bundled sample's files.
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


def evidence_path(firm_root: Path, rel: str) -> Path:
    """A manifest evidence path: `pack/...` reads $COUNTERSIGN_PACK when set, anything else the firm folder."""
    if rel.startswith("pack/") and os.environ.get("COUNTERSIGN_PACK"):
        return pack_root() / rel.removeprefix("pack/")
    return Path(firm_root) / rel


SAMPLE_PACK_ID = "keane-keith"


def pack_id(pack: Path | None = None) -> str:
    """The sample pack's id, or another pack's folder name and a short hash of its path (#297)."""
    p = Path(pack or pack_root()).resolve()
    if p == (sample_firm_root() / "pack").resolve():
        return SAMPLE_PACK_ID
    return f"{p.name}-{hashlib.sha256(str(p).encode()).hexdigest()[:8]}"


def tag_sources(doc, pack: Path | None = None):
    """Stamp `pack` on every source ({file} or {file_id}) of an output from another pack; the sample's is unchanged."""
    pid = pack_id(pack)
    if pid == SAMPLE_PACK_ID:
        return doc
    if isinstance(doc, list):
        return [tag_sources(v, pack) for v in doc]
    if not isinstance(doc, dict):
        return doc
    out = {k: tag_sources(v, pack) for k, v in doc.items()}
    return {**out, "pack": pid} if isinstance(doc.get("file") or doc.get("file_id"), str) else out


PACK = pack_root()
