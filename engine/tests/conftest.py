from pathlib import Path

import pytest

from engine.evidence import FileEvidenceStore
from engine.evidence_sqlite import SqliteEvidenceStore

ADAPTERS = {"file": FileEvidenceStore, "sqlite": lambda root: SqliteEvidenceStore(Path(root) / "evidence.db")}


@pytest.fixture(params=ADAPTERS)
def make(request):
    """The EvidenceStore contract tests run against every adapter (#339): make(root) -> store."""
    return ADAPTERS[request.param]
