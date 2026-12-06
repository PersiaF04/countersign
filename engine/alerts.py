"""Payee-change check: a supplier email that changes bank details from an unknown domain."""
from engine.paths import sample_firm_root
from engine.suppliers import manifest_evidence, payee_alerts, read_bills


def bluebell_phish(client_dir=None) -> dict | None:
    """The sample deal's alert, from the bills and emails its client's manifest lists (#396)."""
    ev = manifest_evidence(client_dir or sample_firm_root() / "clients" / "larkhall")
    return next((a for a in payee_alerts(read_bills(ev["bills"]), ev["emails"]) if a["id"] == "phish.bluebell"), None)
