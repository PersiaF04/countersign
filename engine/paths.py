"""Where the engine finds its data: one resolver for the pack and the sample firm (issue #204).

Set COUNTERSIGN_PACK to read the pack from another directory; evidence paths stay relative to it.
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def pack_root() -> Path:
    """The pack directory: $COUNTERSIGN_PACK if set, else the repo's data/pack."""
    env = os.environ.get("COUNTERSIGN_PACK")
    return Path(env).resolve() if env else ROOT / "data" / "pack"


def sample_firm_root() -> Path:
    """The sample firm: firm.json and clients/<id>/client.json."""
    return ROOT / "samples" / "keane-keith"


PACK = pack_root()
