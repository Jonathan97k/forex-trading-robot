"""Helpers for assembling complete cTrader spot quotes from partial updates."""

from __future__ import annotations


def merge_spot_quote(
    current_bid: float | None,
    current_ask: float | None,
    raw_bid: int,
    raw_ask: int,
    digits: int,
) -> tuple[float | None, float | None, tuple[float, float] | None]:
    """Merge a cTrader spot event; emit only after both valid sides are known.

    Spotware encodes bid and ask independently in units of 1/100000. A spot
    event may update only one side, so the other side must be retained.
    """
    if not 0 <= digits <= 10:
        raise ValueError("digits must be between 0 and 10")
    bid = current_bid
    ask = current_ask
    if raw_bid > 0:
        bid = round(raw_bid / 100000, digits)
    if raw_ask > 0:
        ask = round(raw_ask / 100000, digits)
    if bid is None or ask is None or bid <= 0 or ask <= 0 or ask < bid:
        return bid, ask, None
    return bid, ask, (bid, ask)
