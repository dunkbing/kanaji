#!/usr/bin/env python3
"""Fill empty kanji_data.hanviet values from the readings of variant forms.

hvdic (the source of assets/hanviet.json) has no entry for most Japanese forms
(頼, 舗, 涙) but does for their traditional/variant forms (賴, 鋪, 淚). This
looks up each empty kanji's variants on hvdic and copies their readings.

Variants come from Unihan (kSemanticVariant, kZVariant, kTraditionalVariant,
kJapaneseOldVariant) plus a hand-made map for Japanese forms Unihan doesn't link.
Only rows whose hanviet is empty are touched; 国字 (畑, 峠, 込) stay empty.

Usage:
  curl -LO https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip
  unzip Unihan.zip Unihan_Variants.txt
  python3 scripts/fill-hanviet-from-variants.py path/to/Unihan_Variants.txt [--dry-run]
"""

import json
import re
import sqlite3
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "assets" / "kanaji_data.db"
API_URL = "https://hvdic.thivien.net/transcript-query.json.php"
FIELDS = {"kSemanticVariant", "kZVariant", "kTraditionalVariant", "kJapaneseOldVariant"}
# Japanese form -> traditional form, for pairs Unihan doesn't link.
MANUAL = dict(zip(
    "舗駄巌尭讃鴎壷篭諌頬穣醤繋撹蝋嚢繍焔掻賎涜唖頚渕冴膸欅鴬竃貮鐡聨騨餝弉輌夛溌醗絋鼡檪籘濳蚫嵜",
    "鋪馱巖堯讚鷗壺籠諫頰穰醬繫攪蠟囊繡焰搔賤瀆啞頸淵冱髓櫸鶯竈貳鐵聯驒飾奘輛多潑醱纊鼠櫟藤潛鮑崎",
))
# Unihan links that are wrong for a reading (戠 is not 只; 陦 is 島, not 隯).
SKIP = {"戠", "陦"}


def load_variants(path: str) -> dict[str, list[str]]:
    graph: dict[str, list[str]] = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            code, field, value = line.rstrip("\n").split("\t")
            if field not in FIELDS:
                continue
            a = chr(int(code[2:], 16))
            for h in re.findall(r"U\+([0-9A-F]+)", value):
                b = chr(int(h, 16))
                graph.setdefault(a, []).append(b)
                graph.setdefault(b, []).append(a)
    for a, b in MANUAL.items():
        graph.setdefault(a, []).insert(0, b)
    return graph


def query_hvdic(chars: list[str]) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    for i in range(0, len(chars), 100):
        body = urllib.parse.urlencode(
            {"mode": "trans", "lang": "1", "input": "".join(chars[i : i + 100])}
        ).encode()
        req = urllib.request.Request(
            API_URL,
            data=body,
            headers={"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"},
        )
        for item in json.load(urllib.request.urlopen(req, timeout=30)).get("result", []):
            if item.get("i") and item.get("o"):
                result[item["i"]] = item["o"]
        time.sleep(0.5)
    return result


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    if len(args) != 1:
        sys.exit(__doc__)
    dry_run = "--dry-run" in sys.argv
    graph = load_variants(args[0])

    con = sqlite3.connect(DB_PATH)
    empty = [r[0] for r in con.execute(
        "SELECT kanji FROM kanji_data WHERE hanviet IS NULL OR hanviet = ''"
    ) if r[0] not in SKIP]
    variants = {k: list(dict.fromkeys(graph.get(k, []))) for k in empty}
    readings = query_hvdic(sorted({v for vs in variants.values() for v in vs}))

    fills: dict[str, str] = {}
    for kanji, vs in variants.items():
        # First variant with readings only: merging pulls in unrelated readings (嵜 + 陭 "y").
        found = next((readings[v] for v in vs if v in readings), None)
        if found:
            fills[kanji] = ", ".join(found)

    for kanji, value in fills.items():
        print(f"{kanji}: {value}")
    print(f"filled {len(fills)}, still empty {len(empty) - len(fills)}")

    if not dry_run:
        with con:
            con.executemany(
                "UPDATE kanji_data SET hanviet = ? "
                "WHERE kanji = ? AND (hanviet IS NULL OR hanviet = '')",
                [(value, kanji) for kanji, value in fills.items()],
            )
    con.close()


if __name__ == "__main__":
    main()
