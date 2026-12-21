#!/usr/bin/env python3
"""Generate migrations/schema.sql and migrations/seed.sql from data/castle_towns.json.

The JSON file is the canonical dataset built by build_data.py. This script does
not change values; it only reshapes rows into D1 INSERT statements.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "castle_towns.json"
SCHEMA = ROOT / "migrations" / "schema.sql"
SEED = ROOT / "migrations" / "seed.sql"

BOOL_COLS = {
    "in_100_meijo",
    "in_zoku_100_meijo",
    "in_jawiki_jokamachi_list",
    "is_secondary_row",
    "is_merged",
    "station_main_is_jr",
    "station_central_is_jr",
    "in_matsue_screen",
    "festival_1_castle_related",
    "festival_2_castle_related",
    "is_former_town_row",
}
INT_COLS = {"id", "population_2020", "census_excel_row"}
REAL_COLS = {
    "castle_lat",
    "castle_lon",
    "former_muni_population_2020",
    "former_muni_area_km2",
    "former_muni_density_per_km2",
    "station_main_lat",
    "station_main_lon",
    "station_main_distance_km",
    "station_main_distance_geodesic_km",
    "station_central_lat",
    "station_central_lon",
    "station_central_distance_km",
    "station_central_distance_geodesic_km",
    "distance_km",
    "distance_geodesic_km",
    "distance_rank_desc",
    "distance_percentile",
    "station_central_distance_percentile",
    "area_km2_2020",
    "density_per_km2_2020",
    "pop_vs_matsue_pct",
    "density_vs_matsue_pct",
    "osm_crosscheck_delta_km",
}
JSON_COLS = {
    "validation_flags",
    "castle_coord_source_url",
    "castle_wikipedia_ja_url",
    "castle_type_source_url",
    "castle_layout_source_url",
    "castle_town_list_source_urls",
    "former_municipality_source_url",
    "station_main_source_url",
    "station_central_source_url",
    "population_source_url",
    "area_source_url",
    "festival_source_url",
}
SEARCH_FIELDS = [
    "display_name_ja",
    "display_name_en",
    "city_ja",
    "city",
    "castle_ja",
    "castle",
    "station_main_ja",
    "station_central_ja",
    "prefecture_ja",
    "prefecture_en",
    "city_ascii",
    "former_municipality",
]


def sql_literal(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)
    if isinstance(value, float):
        return repr(value)
    text = str(value).replace("'", "''")
    return f"'{text}'"


def col_type(name: str) -> str:
    if name == "id":
        return "INTEGER PRIMARY KEY"
    if name in BOOL_COLS or name in INT_COLS:
        return "INTEGER"
    if name in REAL_COLS:
        return "REAL"
    return "TEXT"


def haystack(row: dict) -> str:
    parts = [str(row.get(k) or "") for k in SEARCH_FIELDS]
    return " ".join(parts).lower()


def main() -> None:
    data = json.loads(SRC.read_text(encoding="utf-8"))
    rows = data["rows"]
    keys = []
    seen = set()
    for row in rows:
        for key in row:
            if key not in seen:
                seen.add(key)
                keys.append(key)
    if "id" in keys:
        keys = ["id"] + [k for k in keys if k != "id"]

    SCHEMA.parent.mkdir(parents=True, exist_ok=True)
    col_sql = ",\n  ".join(f"{k} {col_type(k)}" for k in keys)
    schema = f"""-- Castle towns D1 schema. Generated for castle-towns-db.
-- Apply with: npx wrangler d1 execute castle-towns-db --local --file=migrations/schema.sql

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS towns;
DROP TABLE IF EXISTS sources;
DROP TABLE IF EXISTS dataset_meta;

CREATE TABLE towns (
  {col_sql},
  search_haystack TEXT NOT NULL
);

CREATE INDEX idx_towns_castle_type ON towns (castle_type);
CREATE INDEX idx_towns_prefecture ON towns (prefecture_ja);
CREATE INDEX idx_towns_former ON towns (is_former_town_row);
CREATE INDEX idx_towns_municipal ON towns (municipal_code);
CREATE INDEX idx_towns_city_ascii ON towns (city_ascii);
CREATE INDEX idx_towns_status_pref_former ON towns (castle_type, prefecture_ja, is_former_town_row);
CREATE INDEX idx_towns_main_distance ON towns (station_main_distance_km);
CREATE INDEX idx_towns_central_distance ON towns (station_central_distance_km);
CREATE INDEX idx_towns_population ON towns (population_2020);
CREATE INDEX idx_towns_density ON towns (density_per_km2_2020);
CREATE INDEX idx_towns_area ON towns (area_km2_2020);
CREATE INDEX idx_towns_matsue_band ON towns (matsue_band);

CREATE TABLE sources (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  url TEXT,
  used_for TEXT,
  accessed TEXT
);

CREATE TABLE dataset_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"""
    SCHEMA.write_text(schema, encoding="utf-8")

    insert_cols = keys + ["search_haystack"]
    col_list = ", ".join(insert_cols)
    lines = [
        "-- Castle towns D1 seed. Generated from data/castle_towns.json.",
        "-- Apply after schema.sql:",
        "--   npx wrangler d1 execute castle-towns-db --local --file=migrations/seed.sql",
        "",
        "DELETE FROM towns;",
        "DELETE FROM sources;",
        "DELETE FROM dataset_meta;",
        "",
    ]
    for row in rows:
        values = []
        for key in keys:
            value = row.get(key)
            if key in JSON_COLS:
                value = json.dumps(value if value is not None else [], ensure_ascii=False, separators=(",", ":"))
            elif key in BOOL_COLS:
                value = None if value is None else (1 if value else 0)
            values.append(sql_literal(value))
        values.append(sql_literal(haystack(row)))
        lines.append(f"INSERT INTO towns ({col_list}) VALUES ({', '.join(values)});")

    lines.append("")
    for i, src in enumerate(data.get("sources") or [], start=1):
        lines.append(
            "INSERT INTO sources (id, source, url, used_for, accessed) VALUES ("
            + ", ".join(
                [
                    str(i),
                    sql_literal(src.get("source")),
                    sql_literal(src.get("url") or None),
                    sql_literal(src.get("used_for")),
                    sql_literal(src.get("accessed")),
                ]
            )
            + ");"
        )

    lines.append("")
    meta_payload = {
        "meta": data.get("meta") or {},
        "stats": data.get("stats") or {},
        "row_count": len(rows),
        "with_main_station": sum(1 for r in rows if r.get("station_main_distance_km") is not None),
    }
    lines.append(
        "INSERT INTO dataset_meta (key, value) VALUES ('bundle', "
        + sql_literal(json.dumps(meta_payload, ensure_ascii=False, separators=(",", ":")))
        + ");"
    )
    lines.append("")
    SEED.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {SCHEMA.relative_to(ROOT)} and {SEED.relative_to(ROOT)} ({len(rows)} towns)")


if __name__ == "__main__":
    main()
