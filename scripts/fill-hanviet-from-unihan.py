#!/usr/bin/env python3
"""Fill empty kanji_data.hanviet values from the Unicode Unihan database.

Many kanji without a Hán Việt reading are Japanese simplified forms (shinjitai,
e.g. 桜, 駅, 県). Their reading is the reading of the traditional form (櫻, 驛,
縣), which the DB already has. Unihan's kJapaneseOldVariant field maps each
shinjitai to its traditional form, so we copy that form's existing hanviet.

Unihan's kVietnamese field is NOT used: it mostly holds chữ Nôm (native
Vietnamese) readings rather than Hán Việt (e.g. 肝 "gan" instead of "can",
畑 "đèn"), so it would put wrong readings in the app.

Only rows whose hanviet is empty are touched; Japanese-only kanji (国字 like
畑, 峠, 込) have no traditional form and stay empty.

Usage:
  curl -LO https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip
  unzip Unihan.zip Unihan_Variants.txt
  python3 scripts/fill-hanviet-from-unihan.py path/to/Unihan_Variants.txt [--dry-run]
"""

import re
import sqlite3
import sys
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "assets" / "kanaji_data.db"


def load_old_variants(variants_path: str) -> dict[str, list[str]]:
    old: dict[str, list[str]] = {}
    with open(variants_path, encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            code, field, value = line.rstrip("\n").split("\t")
            if field != "kJapaneseOldVariant":
                continue
            old[chr(int(code[2:], 16))] = [
                chr(int(hex_code, 16)) for hex_code in re.findall(r"U\+([0-9A-F]+)", value)
            ]
    return old


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    if len(args) != 1:
        sys.exit(__doc__)
    dry_run = "--dry-run" in sys.argv
    old_variants = load_old_variants(args[0])

    con = sqlite3.connect(DB_PATH)
    hanviet = dict(con.execute("SELECT kanji, hanviet FROM kanji_data WHERE hanviet <> ''"))
    empty = [r[0] for r in con.execute(
        "SELECT kanji FROM kanji_data WHERE hanviet IS NULL OR hanviet = ''"
    )]

    fills: dict[str, str] = {}
    for kanji in empty:
        readings: list[str] = []
        for old in old_variants.get(kanji, []):
            for reading in hanviet.get(old, "").split(", "):
                if reading and reading not in readings:
                    readings.append(reading)
        if readings:
            fills[kanji] = ", ".join(readings)

    for kanji, value in fills.items():
        print(f"{kanji} <- {''.join(old_variants[kanji])}: {value}")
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
