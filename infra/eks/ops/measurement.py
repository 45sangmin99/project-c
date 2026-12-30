"""Estimate resource time in the measurement window, never a final AWS bill."""

from datetime import UTC, date, datetime
from decimal import Decimal
from math import isfinite

from control import require


def validate_rates(rates):
    require(
        isinstance(rates, dict)
        and rates.get("region") == "ap-northeast-2"
        and rates.get("currency") == "USD"
        and isinstance(rates.get("instances"), dict)
        and rates["instances"],
        "provide the reviewed Seoul EC2 price sheet",
    )
    try:
        as_of = date.fromisoformat(rates["effectiveOn"])
    except (TypeError, ValueError, KeyError):
        as_of = None
    require(
        as_of and as_of <= datetime.now(UTC).date(),
        "invalid rate effective date",
    )
    for key in ("cluster", "nat", "cache", "alb", "publicIpv4"):
        require(
            key in rates
            and type(rates[key]) in (float, int)
            and 0 <= rates[key] < 1000
            and isfinite(rates[key]),
            "missing base USD/hour rate",
        )
    for price in rates["instances"].values():
        require(
            type(price) in (float, int) and 0 < price < 1000 and isfinite(price),
            "invalid EC2 USD/hour rate",
        )


def estimate(rates, samples, end):
    validate_rates(rates)
    seconds = {}
    missing = set()
    total = Decimal(0)
    intervals = []
    base = sum(
        Decimal(str(rates[k])) for k in ("cluster", "nat", "cache", "alb", "publicIpv4")
    )
    for index, sample in enumerate(samples):
        until = samples[index + 1]["time"] if index + 1 < len(samples) else end
        duration = max(0, until - sample["time"])
        amount = base * duration
        for node in sample["nodes"]:
            name = node["type"]
            seconds[name] = seconds.get(name, 0) + duration
            if name not in rates["instances"]:
                missing.add(name)
                continue
            amount += Decimal(str(rates["instances"][name])) * duration
        total += amount
        intervals.append(
            {
                "start": sample["time"],
                "seconds": duration,
                "attemptPods": sample["attemptPods"],
                "estimatedUsd": round(float(amount / 3600), 8),
            }
        )
    return {
        "status": "incomplete" if missing or not samples else "estimate",
        "scope": "Shared dev runtime, elapsed sample window. Not an AWS invoice or per-user charge.",
        "excludes": [
            "unobserved provisioning and teardown",
            "billing minimums",
            "storage",
            "data processing, LCU and traffic",
            "RDS and other permanent resources",
            "taxes and credits",
        ],
        "effectiveOn": rates["effectiveOn"],
        "ratesUsdPerHour": {
            k: rates[k]
            for k in ("cluster", "nat", "cache", "alb", "publicIpv4", "instances")
        },
        "missingRates": sorted(missing),
        "instanceSeconds": seconds,
        "intervals": intervals,
        "estimatedUsd": round(float(total / 3600), 8)
        if samples and not missing
        else None,
    }
