"""BubbleWatch statistical research: Python companion to the TypeScript app.

Reads the same data snapshot (../data/*.csv, see src/data/snapshot.json) and the
same curated events (src/data/events.json). The episode and similarity code is a
port of src/analytics/*.ts; tests/test_parity.py checks it against the app's
golden values.
"""
