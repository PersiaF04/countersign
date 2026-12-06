"""Where the engine finds its data: one resolver for the pack and the sample firm (issue #204).

Set COUNTERSIGN_PACK to read the pack from another directory; source paths stay relative to it.
Client manifest evidence paths are relative to the firm root (the folder holding clients/); their `pack/...`
paths follow COUNTERSIGN_PACK too (see evidence_path).
"""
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


PACK = pack_root()
