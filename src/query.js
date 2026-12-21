/** Shared query parsing, scoring, and row shaping for the castle-towns API. */

export const STATUSES = ["original tenshu", "reconstructed tenshu", "ruins", "jinya"];
export const X_FIELDS = {
  population: "population_2020",
  density: "density_per_km2_2020",
  area: "area_km2_2020",
  population_2020: "population_2020",
  density_per_km2_2020: "density_per_km2_2020",
  area_km2_2020: "area_km2_2020",
};
export const SORT_KEYS = {
  dist: null,
  town: "city_ascii",
  castle: "castle_ja",
  status: "castle_type",
  main: "station_main_distance_km",
  central: "station_central_distance_km",
  pop: "population_2020",
  area: "area_km2_2020",
  dens: "density_per_km2_2020",
  vsm: null,
  pref: "municipal_code",
};

export const LIST_COLUMNS = [
  "id",
  "municipal_code",
  "display_name_ja",
  "display_name_en",
  "city_ja",
  "city",
  "city_ascii",
  "castle_ja",
  "castle_type",
  "castle_type_source_url",
  "castle_wikipedia_ja_url",
  "castle_coord_source_url",
  "castle_coord_source",
  "castle_lat",
  "castle_lon",
  "prefecture_ja",
  "prefecture_en",
  "is_former_town_row",
  "is_secondary_row",
  "former_municipality",
  "population_2020",
  "area_km2_2020",
  "density_per_km2_2020",
  "population_source_url",
  "area_source_url",
  "pop_vs_matsue_pct",
  "density_vs_matsue_pct",
  "matsue_band",
  "station_main_ja",
  "station_main_distance_km",
  "station_main_source_url",
  "station_central_ja",
  "station_central_distance_km",
  "station_central_source_url",
];

export const JSON_COLUMNS = new Set([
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
]);

export const BOOL_COLUMNS = new Set([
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
]);

const STATUS_ORDER = Object.fromEntries(STATUSES.map((key, i) => [key, i]));

export function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null || value === "") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function shapeRow(row) {
  if (!row) return null;
  const out = { ...row };
  for (const key of JSON_COLUMNS) {
    if (key in out) out[key] = parseJsonArray(out[key]);
  }
  for (const key of BOOL_COLUMNS) {
    if (key in out && out[key] != null) out[key] = Boolean(out[key]);
  }
  return out;
}

export function parseFilters(url) {
  const station = url.searchParams.get("station") === "central" ? "central" : "main";
  const x = X_FIELDS[url.searchParams.get("x") || "population"] || "population_2020";
  const cmp = ["pop", "density", "band"].includes(url.searchParams.get("cmp")) ? url.searchParams.get("cmp") : "pop";
  const former = url.searchParams.get("former") !== "0";
  const pref = (url.searchParams.get("pref") || "").trim();
  const q = (url.searchParams.get("q") || "").trim().slice(0, 80).toLowerCase();
  const rawStatuses = url.searchParams.get("statuses");
  let statuses = STATUSES.slice();
  if (rawStatuses != null) {
    const wanted = new Set(rawStatuses.split(",").map((s) => s.trim()).filter(Boolean));
    statuses = STATUSES.filter((s) => wanted.has(s));
  } else if (url.searchParams.get("jinya") === "0") {
    statuses = STATUSES.filter((s) => s !== "jinya");
  }
  let sort = url.searchParams.get("sort") || "dist";
  if (!(sort in SORT_KEYS) && sort !== "dist") sort = "dist";
  const dir = url.searchParams.get("dir") === "-1" || url.searchParams.get("dir") === "desc" ? -1 : 1;
  return { station, x, cmp, former, pref, q, statuses, sort, dir };
}

export function distOf(row, station) {
  return station === "central" ? row.station_central_distance_km : row.station_main_distance_km;
}

export function matchesFilters(row, filters) {
  if (!filters.statuses.includes(row.castle_type)) return false;
  if (!filters.former && row.is_former_town_row) return false;
  if (filters.pref && row.prefecture_ja !== filters.pref) return false;
  if (filters.q && !(row.search_haystack || "").includes(filters.q)) return false;
  return true;
}

function sortValue(row, filters) {
  const key = filters.sort === "dist" ? (filters.station === "central" ? "central" : "main") : filters.sort;
  if (key === "status") return STATUS_ORDER[row.castle_type] ?? 2;
  if (key === "vsm") return filters.cmp === "density" ? row.density_vs_matsue_pct : row.pop_vs_matsue_pct;
  if (key === "town") return row.city_ascii || row.city;
  const col = SORT_KEYS[key] || (key === "main" || key === "central" ? SORT_KEYS[key] : "station_main_distance_km");
  if (key === "main") return row.station_main_distance_km;
  if (key === "central") return row.station_central_distance_km;
  return row[col];
}

export function sortRows(rows, filters) {
  const dir = filters.dir;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, filters);
    const vb = sortValue(b, filters);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * dir;
  });
}

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function ranks(values) {
  const idx = values.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
  const r = new Array(values.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}

export function spearman(x, y) {
  if (x.length < 3) return null;
  const rx = ranks(x);
  const ry = ranks(y);
  const n = x.length;
  const mx = rx.reduce((a, b) => a + b, 0) / n;
  const my = ry.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - mx;
    const dy = ry[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  const denom = Math.sqrt(sxx * syy);
  return denom ? sxy / denom : null;
}

export function summarize(rows, filters, matsue) {
  const plotted = rows.filter((r) => distOf(r, filters.station) != null && r[filters.x] != null && r[filters.x] > 0);
  const distances = plotted.map((r) => distOf(r, filters.station));
  const n = distances.length;
  const med = median(distances);
  const lt1 = n ? distances.filter((v) => v < 1).length / n : null;
  const mk = matsue ? distOf(matsue, filters.station) : null;
  const inSet = matsue ? plotted.some((r) => r.id === matsue.id) : false;
  const closer = n && mk != null ? distances.filter((v) => v < mk).length : 0;
  const pct = n && mk != null ? (100 * closer) / n : null;
  const rank = n && mk != null ? distances.filter((v) => v > mk).length + 1 : null;
  const rho = spearman(
    plotted.map((r) => r[filters.x]),
    distances,
  );
  const noRail = rows.filter((r) => distOf(r, filters.station) == null);
  return {
    n_shown: rows.length,
    n_plotted: n,
    median_km: med,
    share_under_1km: lt1,
    spearman_rho: rho,
    matsue_km: mk,
    matsue_in_selection: inSet,
    matsue_pct_farther_than: pct,
    matsue_rank_desc: inSet ? rank : null,
    no_rail: noRail.map((r) => ({
      id: r.id,
      display_name_ja: r.display_name_ja,
    })),
  };
}

export function chartBounds(rows) {
  const bounds = {};
  for (const field of ["population_2020", "density_per_km2_2020", "area_km2_2020"]) {
    const xs = rows.map((r) => r[field]).filter((v) => v != null && v > 0);
    bounds[field] = xs.length ? { min: Math.min(...xs), max: Math.max(...xs) } : { min: 1, max: 10 };
  }
  const dmax = Math.max(
    0,
    ...rows.map((r) => Math.max(r.station_main_distance_km || 0, r.station_central_distance_km || 0)),
  );
  return { x: bounds, dmax };
}
