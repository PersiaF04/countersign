"""python -m engine.quality [--seed S] [-n N] [--write]: print precision and recall per catch; --write saves docs/quality.md."""
import argparse
from pathlib import Path

from engine.quality.harness import N, SEED, evaluate, table
from engine.quality.mutate import flips

DOC = Path(__file__).resolve().parents[2] / "docs" / "quality.md"

if __name__ == "__main__":
    ap = argparse.ArgumentParser(prog="python -m engine.quality")
    ap.add_argument("--seed", type=int, default=SEED)
    ap.add_argument("-n", type=int, default=N)
    ap.add_argument("--write", action="store_true", help=f"write the table to {DOC.name}")
    a = ap.parse_args()
    out = table(evaluate(a.seed, a.n), a.seed, a.n, flips(a.seed, a.n))
    print(out)
    if a.write:
        DOC.write_text(out, encoding="utf-8", newline="\n")
