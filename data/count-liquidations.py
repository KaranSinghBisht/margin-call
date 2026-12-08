"""Counts the wallets Phoenix liquidated on the night of December 3, 2026, and when each one went.

Every lit window on the first screen is one of these wallets. The count comes from two public sources:

1. Phoenix's own trade feed lists every fill, with the instruction that caused it. Keep the liquidations.
2. Solana says which account each of those transactions liquidated, and who owns that account.

    python3 data/count-liquidations.py            # about a quarter of an hour, kept slow for the public servers

Writes web/src/ui/data/liquidations.json. Standard library only.
"""

import base64
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

PHOENIX_API = "https://perp-api.phoenix.trade"
SOLANA_RPC = "https://api.mainnet-beta.solana.com"
PHOENIX_PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih"
OUTPUT = Path(__file__).resolve().parents[1] / "web" / "src" / "ui" / "data" / "liquidations.json"

NEW_YORK = timezone(timedelta(hours=-5))
START = datetime(2026, 12, 2, 23, 0, tzinfo=NEW_YORK).timestamp()
NOON = datetime(2026, 12, 3, 12, 0, tzinfo=NEW_YORK).timestamp()
END = datetime(2026, 12, 3, 18, 0, tzinfo=NEW_YORK).timestamp()

LIQUIDATION = "LiquidateViaMarketOrder"
# First 8 bytes of sha256("global:liquidate_via_market_order"). The account being liquidated is the fifth one listed.
LIQUIDATE = bytes.fromhex("fbf1b86c46467fc6")
LIQUIDATED_ACCOUNT = 4
# Where a Phoenix trader account keeps its owner.
OWNER = slice(56, 88)

ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def to_base58(data: bytes) -> str:
    number, text = int.from_bytes(data, "big"), ""
    while number:
        number, digit = divmod(number, 58)
        text = ALPHABET[digit] + text
    return "1" * (len(data) - len(data.lstrip(b"\0"))) + text


def from_base58(text: str) -> bytes:
    number = 0
    for letter in text:
        number = number * 58 + ALPHABET.index(letter)
    zeros = len(text) - len(text.lstrip("1"))
    return bytes(zeros) + number.to_bytes((number.bit_length() + 7) // 8, "big")


def fetch(url: str, body: dict | None = None) -> dict:
    """Tries again when a public server is busy, and gives up loudly."""
    data = json.dumps(body).encode() if body else None
    request = urllib.request.Request(url, data=data, headers={"content-type": "application/json", "user-agent": "curl/8"})
    for attempt in range(10):
        try:
            with urllib.request.urlopen(request, timeout=40) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError) as error:
            if isinstance(error, urllib.error.HTTPError) and error.code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"no answer from {urllib.parse.urlsplit(url).netloc}")


def rpc(method: str, params: list) -> dict | list | None:
    reply = fetch(SOLANA_RPC, {"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    if "error" in reply:
        raise RuntimeError(f"{method}: {reply['error'].get('message')}")
    return reply["result"]


def liquidation_fills() -> list[dict]:
    markets = [market["symbol"] for market in fetch(f"{PHOENIX_API}/v1/view/markets")["markets"]]
    fills = []
    for market in markets:
        query = {"limit": 1000, "startTime": int(START * 1000), "endTime": int(END * 1000)}
        while True:
            page = fetch(f"{PHOENIX_API}/v1/trades/{urllib.parse.quote(market)}/fills?{urllib.parse.urlencode(query)}")
            fills += [fill for fill in page["data"] if fill["instructionType"] == LIQUIDATION]
            time.sleep(0.15)
            if not page.get("hasMore") or not page.get("nextCursor"):
                break
            query["cursor"] = page["nextCursor"]
    return fills


def liquidated_accounts(signature: str) -> tuple[float, set[str]]:
    """When a transaction landed, and the Phoenix accounts it liquidated."""
    options = {"encoding": "json", "maxSupportedTransactionVersion": 0, "commitment": "finalized"}
    transaction = rpc("getTransaction", [signature, options])
    if transaction is None:
        raise RuntimeError(f"transaction {signature} not found")
    message, meta = transaction["transaction"]["message"], transaction["meta"]
    loaded = meta.get("loadedAddresses") or {}
    keys = message["accountKeys"] + loaded.get("writable", []) + loaded.get("readonly", [])
    inner = [instruction for group in meta.get("innerInstructions") or [] for instruction in group["instructions"]]
    found = {
        keys[instruction["accounts"][LIQUIDATED_ACCOUNT]]
        for instruction in message["instructions"] + inner
        if keys[instruction["programIdIndex"]] == PHOENIX_PROGRAM and from_base58(instruction["data"])[:8] == LIQUIDATE
    }
    return transaction["blockTime"], found


def owners_of(accounts: list[str]) -> dict[str, str]:
    owners = {}
    for start in range(0, len(accounts), 100):
        batch = accounts[start : start + 100]
        options = {"encoding": "base64", "dataSlice": {"offset": 0, "length": OWNER.stop}}
        for account, value in zip(batch, rpc("getMultipleAccounts", [batch, options])["value"]):
            if value is None or value["owner"] != PHOENIX_PROGRAM:
                raise RuntimeError(f"{account} is no longer a Phoenix account")
            owners[account] = to_base58(base64.b64decode(value["data"][0])[OWNER])
        time.sleep(1)
    return owners


def main() -> None:
    fills = liquidation_fills()
    closed_usd: dict[str, float] = defaultdict(float)
    for fill in fills:
        closed_usd[fill["transactionSignature"]] += abs(float(fill["quoteQty"]))
    sys.stdout.write(f"{len(fills)} liquidation fills in {len(closed_usd)} transactions\n")

    landed: dict[str, float] = {}
    first_hit: dict[str, float] = {}
    for signature in closed_usd:
        landed[signature], accounts = liquidated_accounts(signature)
        for account in accounts:
            first_hit[account] = min(first_hit.get(account, END), landed[signature])
        time.sleep(0.22)

    first_per_wallet: dict[str, float] = {}
    for account, owner in owners_of(list(first_hit)).items():
        first_per_wallet[owner] = min(first_per_wallet.get(owner, END), first_hit[account])

    until_noon = {
        "wallets": sum(when <= NOON for when in first_per_wallet.values()),
        "closedUsd": round(sum(usd for signature, usd in closed_usd.items() if landed[signature] <= NOON)),
    }
    result = {
        "source": "Phoenix liquidations on Solana mainnet (LiquidateViaMarketOrder), first one per wallet",
        "startMs": int(START * 1000),
        "minutes": sorted(round((when - START) / 60, 1) for when in first_per_wallet.values()),
        "untilNoon": until_noon,
    }
    OUTPUT.write_text(json.dumps(result, separators=(",", ":")))
    sys.stdout.write(f"{len(first_per_wallet)} wallets by 6 PM, {until_noon['wallets']} by noon, ${until_noon['closedUsd']:,} closed by noon\n")


if __name__ == "__main__":
    main()
