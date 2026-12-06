"""False-alarm harness (#343): no catch fires on clean synthetic books, every injected fault is caught once."""
import pytest

from engine.quality.__main__ import DOC
from engine.quality.harness import evaluate, table
from engine.quality.synth import CATCHES

STATS = evaluate()

@pytest.mark.parametrize("catch", CATCHES)
def test_no_false_alarms_and_no_misses(catch):
    s = STATS[catch]
    print(f"{catch}: precision {s['precision']:.2f} recall {s['recall']:.2f}")
    assert (s["fp"], s["fn"]) == (0, 0), s["misses"]
    assert s["tp"] > 0


def test_docs_quality_matches_the_harness():
    assert DOC.read_text(encoding="utf-8") == table(STATS), "run: python -m engine.quality --write"
