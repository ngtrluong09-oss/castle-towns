import {
  LIST_COLUMNS,
  STATUSES,
  chartBounds,
  matchesFilters,
  parseFilters,
  shapeRow,
  sortRows,
  summarize,
} from "./query.js";

const LIST_SELECT = LIST_COLUMNS.join(", ") + ", search_haystack";

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? "public, max-age=30" : "no-store",
      ...extra,
    },
  });
}

async function allTowns(db, columns = "*") {
  const { results } = await db.prepare(`SELECT ${columns} FROM towns ORDER BY id`).all();
  return results || [];
}

async function metaBundle(db) {
  const row = await db.prepare("SELECT value FROM dataset_meta WHERE key = ?").bind("bundle").first();
  if (!row) return { meta: {}, stats: {}, row_count: 0, with_main_station: 0 };
  return JSON.parse(row.value);
}

async function loadSources(db) {
  const { results } = await db.prepare("SELECT source, url, used_for, accessed FROM sources ORDER BY id").all();
  return results || [];
}

function matsueOf(rows) {
  return rows.find((r) => r.city_ja === "松江市" && !r.is_secondary_row) || null;
}

function publicListRow(row) {
  const shaped = shapeRow(row);
  delete shaped.search_haystack;
  return shaped;
}

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { Allow: "GET, POST, OPTIONS" } });
  }

  try {
    if (path === "/api/facets" && request.method === "GET") return await facets(env);
    if (path === "/api/method" && request.method === "GET") return await method(env);
    if (path === "/api/towns" && request.method === "GET") return await listTowns(env, url);
    if (path === "/api/summary" && request.method === "GET") return await summary(env, url);
    if (path === "/api/towns/lookup" && request.method === "GET") return await lookupTown(env, url);
    const detail = path.match(/^\/api\/towns\/(\d+)$/);
    if (detail && request.method === "GET") return await townDetail(env, Number(detail[1]));
    const exp = path.match(/^\/api\/export\/([A-Za-z0-9._-]+)$/);
    if (exp && request.method === "GET") return await exportFile(env, exp[1]);
    if (path.startsWith("/api/")) return json(404, { error: "Not found." });
    return null;
  } catch (err) {
    console.log(JSON.stringify({ event: "api_error", path, message: err instanceof Error ? err.message : String(err) }));
    return json(500, { error: "Could not load castle town data." });
  }
}

async function facets(env) {
  const rows = (await allTowns(env.DB, "id, city_ja, city_ascii, municipal_code, prefecture_ja, prefecture_en, castle_type, is_secondary_row, is_former_town_row, population_2020, density_per_km2_2020, area_km2_2020, station_main_ja, station_central_ja, station_main_distance_km, station_central_distance_km, display_name_ja, display_name_en, pop_vs_matsue_pct, density_vs_matsue_pct, matsue_band")).map(shapeRow);
  const bundle = await metaBundle(env.DB);
  const status_counts = Object.fromEntries(STATUSES.map((key) => [key, 0]));
  for (const row of rows) {
    if (row.castle_type in status_counts) status_counts[row.castle_type] += 1;
  }
  const prefs = [];
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.prefecture_ja)) continue;
    seen.add(row.prefecture_ja);
    prefs.push({ prefecture_ja: row.prefecture_ja, prefecture_en: row.prefecture_en, municipal_code: row.municipal_code });
  }
  prefs.sort((a, b) => a.municipal_code.localeCompare(b.municipal_code));
  const matsue = matsueOf(rows);
  return json(200, {
    total: rows.length,
    with_main_station: bundle.with_main_station,
    status_counts,
    prefectures: prefs,
    matsue,
    bounds: chartBounds(rows),
    meta: bundle.meta,
  });
}

async function method(env) {
  const bundle = await metaBundle(env.DB);
  const sources = await loadSources(env.DB);
  return json(200, { sources, stats: bundle.stats, meta: bundle.meta });
}

async function filteredRows(env, url) {
  const filters = parseFilters(url);
  const rows = (await allTowns(env.DB, LIST_SELECT)).map(shapeRow);
  const matched = rows.filter((row) => matchesFilters(row, filters));
  return { filters, rows, matched };
}

async function listTowns(env, url) {
  const { filters, rows, matched } = await filteredRows(env, url);
  const matsue = matsueOf(rows);
  const sorted = sortRows(matched, filters);
  return json(200, {
    filters,
    total: rows.length,
    rows: sorted.map(publicListRow),
    summary: summarize(matched, filters, matsue),
  });
}

async function summary(env, url) {
  const { filters, rows, matched } = await filteredRows(env, url);
  return json(200, { filters, summary: summarize(matched, filters, matsueOf(rows)) });
}

async function lookupTown(env, url) {
  const town = (url.searchParams.get("town") || "").trim();
  if (!town) return json(400, { error: "town is required." });
  const row = await env.DB.prepare(
    "SELECT id, municipal_code, city_ascii FROM towns WHERE municipal_code = ? OR city_ascii = ? ORDER BY id LIMIT 1",
  ).bind(town, town).first();
  if (!row) return json(404, { error: "Town not found." });
  return json(200, row);
}

async function townDetail(env, id) {
  if (!Number.isInteger(id) || id < 0) return json(400, { error: "Invalid town id." });
  const row = await env.DB.prepare("SELECT * FROM towns WHERE id = ?").bind(id).first();
  if (!row) return json(404, { error: "Town not found." });
  return json(200, { town: publicListRow(row) });
}

function csvEscape(value) {
  if (value == null) return "";
  const text = Array.isArray(value) ? value.join(" | ") : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

async function exportFile(env, name) {
  if (name === "stats_v2.json") {
    const bundle = await metaBundle(env.DB);
    return new Response(JSON.stringify(bundle.stats, null, 1), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="stats_v2.json"',
      },
    });
  }
  if (name === "sources_v2.csv") {
    const sources = await loadSources(env.DB);
    const header = "source,url,used_for,accessed";
    const lines = [header, ...sources.map((s) => [s.source, s.url, s.used_for, s.accessed].map(csvEscape).join(","))];
    return new Response(lines.join("\n") + "\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="sources_v2.csv"',
      },
    });
  }
  if (name === "castle_towns_v2.csv") {
    const rows = (await allTowns(env.DB)).map(shapeRow);
    if (!rows.length) return json(404, { error: "No rows." });
    const cols = Object.keys(rows[0]).filter((k) => k !== "id" && k !== "is_former_town_row" && k !== "search_haystack");
    const lines = [cols.join(",")];
    for (const row of rows) lines.push(cols.map((c) => csvEscape(row[c])).join(","));
    return new Response(lines.join("\n") + "\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="castle_towns_v2.csv"',
      },
    });
  }
  return json(404, { error: "Unknown export." });
}
