import assert from "node:assert/strict";
import test from "node:test";
import { matchesFilters, median, parseFilters, spearman, summarize } from "./query.js";

test("median matches the explorer's even/odd rule", () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test("spearman is 1 for a perfect rank match", () => {
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
});

test("filters hide jinya, former towns, and unmatched search text", () => {
  const filters = parseFilters(new URL("https://example.test/api/towns?jinya=0&former=0&q=matsue"));
  const matsue = {
    castle_type: "original tenshu",
    is_former_town_row: 0,
    prefecture_ja: "島根県",
    search_haystack: "松江城 matsue castle",
  };
  const jinya = { ...matsue, castle_type: "jinya", search_haystack: "matsue jinya" };
  const former = { ...matsue, is_former_town_row: 1 };
  assert.equal(matchesFilters(matsue, filters), true);
  assert.equal(matchesFilters(jinya, filters), false);
  assert.equal(matchesFilters(former, filters), false);
});

test("summary uses plotted distances only", () => {
  const filters = parseFilters(new URL("https://example.test/api/summary?station=main&x=population"));
  const rows = [
    { id: 1, population_2020: 100, station_main_distance_km: 0.4, display_name_ja: "A" },
    { id: 2, population_2020: 200, station_main_distance_km: 1.8, display_name_ja: "B" },
    { id: 3, population_2020: 300, station_main_distance_km: null, display_name_ja: "C（x）" },
  ];
  const matsue = { id: 2, station_main_distance_km: 1.8 };
  const summary = summarize(rows, filters, matsue);
  assert.equal(summary.n_shown, 3);
  assert.equal(summary.n_plotted, 2);
  assert.equal(summary.median_km, 1.1);
  assert.equal(summary.no_rail.length, 1);
});
