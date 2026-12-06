"""Synthetic books (#343): reproducible from the seed, clean by construction, one fault per inject."""
import random

import pytest

from engine.quality.synth import CATCHES, client, inject


def test_books_are_reproducible_from_the_seed():
    assert client(343, 7) == client(343, 7) != client(343, 8)


def test_clean_books_stay_under_the_vat_threshold_and_protect_deposits_in_time():
    c = client(343, 0)
    assert sum(r["pence"] for r in c["invoices"]) < 9_000_000 * 0.85
    assert all(p["date"] >= d["date"] for d, p in zip(c["deposits"], c["protections"]))


@pytest.mark.parametrize("catch", CATCHES)
def test_inject_changes_a_copy(catch):
    c = client(343, 1)
    assert inject(c, catch, random.Random(1)) != c == client(343, 1)


def test_inject_rejects_an_unknown_catch():
    with pytest.raises(ValueError):
        inject(client(343, 1), "nope", random.Random(1))
