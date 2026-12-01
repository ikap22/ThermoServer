-- PLANNED schema from AGENTS.md; no SQLite database is implemented.
CREATE TABLE thermal_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  facility_id TEXT NOT NULL, year INTEGER NOT NULL, zone_type TEXT NOT NULL,
  mean_surface_temp_c REAL NOT NULL, median_surface_temp_c REAL NOT NULL,
  delta_vs_c1_rangeland_c REAL NOT NULL, delta_vs_c2_cropland_c REAL NOT NULL,
  ndvi_mean REAL, UNIQUE (facility_id, year, zone_type));
