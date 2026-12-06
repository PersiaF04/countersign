"""One rule for naming a payee (#513), shared by bank_change's payees (engine/suppliers.py) and the payment run's
history (engine/payment_run.py), so a catch's `supplier` is always the key the run looks the line up by."""
import re


def words(name: str) -> tuple[str, ...]:
    return tuple(re.findall(r"[a-z0-9]+", name.replace("_", " ").casefold()))


def payee_key(name: str) -> str:
    """First word of the name, letters and digits only: 'BLUEBELL COFFEE IMPORT' and 'bluebell_coffee' -> 'bluebell'."""
    return re.sub(r"[^a-z0-9]", "", (name.replace("_", " ").split() or [""])[0].casefold())


BACS_NAME = 18  # a Standard 18 record's payee name field; longer names are cut at it


def _field(name: str) -> str:
    """A BACS payee field as compared: case and the spaces round it ignored, and a file name's underscores are spaces
    (a PDF bill's supplier is its file name, 'acme_chemicals_laboratories', Devin on #559)."""
    return name.replace("_", " ").strip().casefold()


def payee_keys(names, spellings=None):
    """Name -> payee key. The first word, unless two of `names` (suppliers, or a history's keys) share it; then the
    supplier the name is: the longest one whose words start the name ('OAK PACKAGING LTD' -> 'oak_packaging'), else the
    one shared name the name's words start ('Oak Packaging' -> 'oak_packaging_ltd'). A name that is none of them, or
    could be several ('OAK'), gets a key of its own, so it never takes another supplier's history or hold.
    key(name, bacs=True) reads a BACS line's payee field (#554): first the one supplier whose name, cut to BACS_NAME
    characters, is the line ('ACME CHEMICALS LAB' -> Acme Chemicals Laboratories, not Acme Chemicals Lab Hire). A
    history's keys have lost their punctuation, so `spellings` ({name: [the suppliers' own spellings]}) gives the names
    to cut."""
    firsts = {}
    for n in names:
        cut = {_field(x[:BACS_NAME]) for x in (spellings or {}).get(n) or [n]}  # the field as written
        firsts.setdefault(payee_key(n), {}).setdefault(words(n), set()).update(cut)

    def key(name: str, bacs: bool = False) -> str:
        w, first = words(name), payee_key(name)
        shared = firsts.get(first, {})
        if len(shared) <= 1:
            return first
        full = [s for s in shared if w[:len(s)] == s]
        raw = _field(name)  # the field itself first ("ACME CHEMICALS /LA" is not "ACME CHEMICALS LA")
        exact = [s for s, cuts in shared.items() if raw in cuts and w != s] if bacs else []
        clipped = exact if len(exact) == 1 or not bacs else [
            s for s, cuts in shared.items() if w != s and w in map(words, cuts)]
        part = [s for s in shared if s[:len(w)] == w]  # whole words: "Oak Packaging" for Oak Packaging Ltd
        if not part and len(name.strip()) >= BACS_NAME:  # a BACS name clipped mid-word: "OAK PACKAGING LIMI"
            part = [s for s in shared if s[:len(w) - 1] == w[:-1] and s[len(w) - 1:len(w)]
                    and s[len(w) - 1].startswith(w[-1])]
        pick = (max(full, key=len) if full else clipped[0] if len(clipped) == 1 else w if clipped
                else part[0] if len(part) == 1 else w)
        return "_".join(pick)
    return key
