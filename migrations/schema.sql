-- Castle towns D1 schema. Generated for castle-towns-db.
-- Apply with: npx wrangler d1 execute castle-towns-db --local --file=migrations/schema.sql

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS towns;
DROP TABLE IF EXISTS sources;
DROP TABLE IF EXISTS dataset_meta;

CREATE TABLE towns (
  id INTEGER PRIMARY KEY,
  municipal_code TEXT,
  display_name_en TEXT,
  display_name_ja TEXT,
  city_ja TEXT,
  city TEXT,
  prefecture_ja TEXT,
  prefecture_en TEXT,
  castle_ja TEXT,
  castle TEXT,
  castle_qid TEXT,
  castle_lat REAL,
  castle_lon REAL,
  castle_coord_source TEXT,
  castle_type TEXT,
  castle_type_detail TEXT,
  castle_layout TEXT,
  tenshu_infobox_raw TEXT,
  han TEXT,
  in_100_meijo INTEGER,
  in_zoku_100_meijo INTEGER,
  in_jawiki_jokamachi_list INTEGER,
  list_source TEXT,
  row_origin TEXT,
  is_secondary_row INTEGER,
  other_castles_in_city TEXT,
  is_merged INTEGER,
  merger_type TEXT,
  former_municipality TEXT,
  former_muni_population_2020 REAL,
  former_muni_area_km2 REAL,
  former_muni_density_per_km2 REAL,
  station_main_ja TEXT,
  station_main_qid TEXT,
  station_main_lat REAL,
  station_main_lon REAL,
  station_main_operators TEXT,
  station_main_lines TEXT,
  station_main_is_jr INTEGER,
  station_main_rule TEXT,
  station_main_distance_km REAL,
  station_main_distance_geodesic_km REAL,
  station_central_ja TEXT,
  station_central_qid TEXT,
  station_central_lat REAL,
  station_central_lon REAL,
  station_central_operators TEXT,
  station_central_lines TEXT,
  station_central_is_jr INTEGER,
  station_central_rule TEXT,
  station_central_distance_km REAL,
  station_central_distance_geodesic_km REAL,
  distance_km REAL,
  distance_geodesic_km REAL,
  distance_rank_desc REAL,
  distance_percentile REAL,
  station_central_distance_percentile REAL,
  population_2020 INTEGER,
  area_km2_2020 REAL,
  density_per_km2_2020 REAL,
  population_source TEXT,
  census_excel_row INTEGER,
  pop_vs_matsue_pct REAL,
  density_vs_matsue_pct REAL,
  matsue_band TEXT,
  in_matsue_screen INTEGER,
  screen_central_core_type TEXT,
  festival_1 TEXT,
  festival_1_castle_related INTEGER,
  festival_2 TEXT,
  festival_2_castle_related INTEGER,
  festival_status TEXT,
  osm_crosscheck_delta_km REAL,
  validation_flags TEXT,
  city_ascii TEXT,
  castle_coord_source_url TEXT,
  castle_wikipedia_ja_url TEXT,
  castle_type_source_url TEXT,
  castle_layout_source_url TEXT,
  castle_town_list_source_urls TEXT,
  former_municipality_source_url TEXT,
  station_main_source_url TEXT,
  station_central_source_url TEXT,
  population_source_url TEXT,
  area_source_url TEXT,
  festival_source_url TEXT,
  is_former_town_row INTEGER,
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
