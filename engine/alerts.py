"""Payee-change check: a supplier email that changes bank details from an unknown domain."""
from engine.suppliers import payee_alerts


def bluebell_phish() -> dict | None:
    return next((a for a in payee_alerts() if a["id"] == "phish.bluebell"), None)
