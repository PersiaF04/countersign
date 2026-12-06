"""False-alarm harness (#343): no catch fires on clean synthetic books, every injected fault is caught once."""
import pytest

from engine.quality.__main__ import DOC
from engine.quality.harness import evaluate, table
from engine.quality.mutate import flips
from engine.quality.synth import CATCHES

STATS = evaluate()
FLIPS = flips()

@pytest.mark.parametrize("catch", CATCHES)
def test_no_false_alarms_and_no_misses(catch):
    s = STATS[catch]
    print(f"{catch}: precision {s['precision']:.2f} recall {s['recall']:.2f}")
    assert (s["fp"], s["fn"]) == (0, 0), s["misses"]
    assert s["tp"] > 0


def test_docs_quality_matches_the_harness():
    assert DOC.read_text(encoding="utf-8") == table(STATS, flips=FLIPS), "run: python -m engine.quality --write"


def test_mutation_never_makes_a_catch_miss_its_fault():
    lost = {k: m for k, v in FLIPS.items() for m, (_, _, miss) in v.items() if miss}
    assert lost == {}, lost


def test_mutation_counts_every_run_a_catch_can_take():
    assert FLIPS["vat_threshold"]["date ±1 day"][0] == 2 * 50 and FLIPS["cis_verification"]["date ±1 day"][0] == 0
