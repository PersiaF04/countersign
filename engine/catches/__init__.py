"""Catch library: what a client didn't ask about but their accountant should hear first (#213).

Each catch is a pure function over a client's evidence rows and returns an alert in the shape
engine/CONTRACT.md defines, or None. Nothing here reads files: callers pass rows that already
carry their sources, so the same catch runs for any client of any firm.
"""
