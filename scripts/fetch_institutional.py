"""Record Yahoo major-holder snapshots by observation date, never by report quarter."""
import json
import math
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "data" / "institutional_ownership.json"
ET = ZoneInfo("America/New_York")


def ownership(ticker):
    holders = ticker.major_holders
    if holders is None or "institutionsPercentHeld" not in holders.index:
        raise ValueError("No institutional share fraction")
    ratio = float(holders.at["institutionsPercentHeld", "Value"])
    # Some reported ratios exceed 100%. Preserve the source value, never clamp.
    if not math.isfinite(ratio) or ratio < 0:
        raise ValueError("Invalid institutional share fraction")
    return ratio


def collect(symbols, lookup, path=DEST, now=lambda: datetime.now(ET)):
    data = json.loads(path.read_text()) if path.exists() else {
        "source": "Yahoo Finance · institutionsPercentHeld", "tickers": {}}
    errors = {}
    for sym in symbols:
        try:
            value = ownership(lookup(sym.replace(".", "-")))
        except Exception as exc:
            errors[sym] = type(exc).__name__
            continue
        observed = now()
        history = data["tickers"].setdefault(sym, {})
        history[observed.date().isoformat()] = value
    data.update(checked_at=now().isoformat(timespec="seconds"), errors=errors)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1, allow_nan=False) + "\n")
    tmp.replace(path)
    print(f"Institutional ownership: {len(symbols)-len(errors)}/{len(symbols)} updated", errors)
    return len(symbols) - len(errors)


if __name__ == "__main__":
    import yfinance as yf
    from _cfg import load_tickers
    if not collect(load_tickers()[0], yf.Ticker):
        raise SystemExit("No new institutional ownership observations")
