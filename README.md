# ThermoServer — satellite observations

The map and API publish satellite-derived observations. Each campus’s Research tab
adds cited agency records and clearly labeled operator statements.
It retains the satellite basemap and **2008–2026** timeline. Forecasts, simulated
acreage controls, estimated power, unsupported utility percentages, and supplied
campus acreage/commissioning figures have been removed from the app and API.

## Run locally

```sh
python3 -m venv venv
venv/bin/python -m pip install -r requirements-dev.txt
venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000/frontend/index.html>,
<http://127.0.0.1:8000/frontend/index.html?campus=msft-columbia&panel=research>, or <http://127.0.0.1:8000/docs>.
The app uses the included SQLite file and exported JSON/GeoJSON. It does not load
a model or process satellite rasters. The browser needs internet for its libraries
and contemporary Esri satellite imagery; the year slider changes the Landsat
observations, not the date of that background imagery.

## Published measurements

- Summer zone statistics: **304 records**, four campuses × 19 summers × A/B/C1/C2.
  Means, medians, mean NDVI, and differences from the two reference groups come
  from masked raster pixels in `data/thermal_metrics.db`.
- Measured distance profiles: **608 records**, eight 250 m rings per campus/year.
  Charts show actual ring means, their valid raster-cell counts, and the same-year
  C2 reference. The first ring includes the mapped campus polygon. No curve is fitted.
- Mapped polygon area: calculated from the OSM-derived geometry in EPSG:32611,
  divided by 4046.8564224 m² per acre. This is a mapped footprint area, not a verified
  total campus property area. Supplied acreage figures are no longer published.
- NDVI groups: C1 uses NDVI below 0.20 and C2 at least 0.50 in the current dataset.
  Actual yearly thresholds come from the provenance table and appear in the drawer.
  They are vegetation proxies, not independently verified land-use classifications.
  Database field names mentioning rangeland/cropland are retained for compatibility.
- Scene counts, dates, and cloud cover come from the saved scene provenance JSON.
- Moran's I and permutation p-values are recalculated from raster block means.
  Hot/cool patches use explicit neighbor thresholds; they are not claimed as
  statistically significant local clusters. Map colors use the mean of the four
  campus C2 reference means; campus marker differences use each campus's own C2.

The static JSON snapshot is exported from the same database as the API. API
failure uses those measured values, never a formula or a different NDVI cutoff.
Historical line charts connect observed summer values without curve smoothing;
bar charts start at 0°C. Temperatures are satellite-derived surface temperatures,
not air or server temperatures, and the differences do not establish causation.

## Research inside each campus

Click a mapped campus or choose it from the selector. Its drawer has Measurements
and Research tabs. Research shows only that campus's satellite comparisons,
source-linked official records and operator statements, and evidence gaps. The selected year updates its local findings. There is no separate Research
navigation page; old `research.html` URLs redirect into the matching campus tab.
The tabs support keyboard arrows and Home/End. Measurement charts resize on return.

Campus polygons have full-opacity cyan outlines with a dark halo above the heat
layers; the selected campus has a yellow outline and label frame. These are mapped
geometry highlights, separate from temperature colors. Historical measurements
and heat-map data have not been changed.

`frontend/research-sources.json` contains selected primary sources checked on
December 7, 2026. Official records and operator statements have separate labels,
dated links, and explicit limits. Vantage's reported 68 acres / 89 MW and H5's
40 MW at full buildout are cited operator statements, not measured electricity
consumption or satellite-derived quantities. No such figures return to the API.

The source-linked approach is inspired by Brockovich Data Center Reporting.
ThermoServer is independent and imports no community allegations. The records are
a dated selection, not an exhaustive or live compliance inventory. The Research tab has no “What’s next” section or simulator.

## API: measurements only

- `GET /api/facilities`: sourced identity, mapped geometry, calculated polygon area.
- `GET /api/facilities/{id}/timeseries`: 2008–2026 observed statistics.
- `GET /api/facilities/{id}/distance?year=2024`: eight measured distance rings.

Unknown campuses return 404, invalid years return 422. `/api/forecast` was removed.
The deployed API never reads raster files. Local CORS is allowed; set
`CORS_ORIGINS` to the exact Vercel HTTPS origin for deployment.

## Rebuild measurements

Raw rasters exist locally and are Git-ignored. The full submission ZIP includes
them; the compact ZIP runs the saved app but omits them.

```sh
# Only for fresh imagery / footprint updates (network required):
venv/bin/python pipeline/fetch_landsat.py --year all --force
venv/bin/python pipeline/compute_buffers.py
# Local processing from saved rasters and geometries:
venv/bin/python pipeline/compute_buffers.py --metrics
venv/bin/python pipeline/export_observations.py
venv/bin/python pipeline/export_map_assets.py
venv/bin/python -m pytest tests -q -s
```

The existing composites use up to four selected clear scenes per summer (up to
six for the Landsat 7 fallback). Modern scene selection now keeps all qualifying
Landsat 8/9 scenes, but an all-scene network rerun is still outstanding. Current
values are actual statistics from the saved composites, not proof of completing
that rerun. 2008–2011 use coarser Landsat 5 thermal data; 2012 has Landsat 7 gaps.
Raster-cell counts do not imply independent native-resolution observations.

## Evidence and deployment

`PROJECT_STATUS.md` records the audit and remaining work. `submission/evidence/`
contains current measured-data screenshots and test reports. The current package
is generated with `venv/bin/python scripts/package_submission.py`.

```sh
# Playwright must be installed and the local API running:
NODE_PATH=/path/to/node_modules node scripts/check_observations.cjs
NODE_PATH=/path/to/node_modules node scripts/check_responsive.cjs
NODE_PATH=/path/to/node_modules node scripts/check_research.cjs
NODE_PATH=/path/to/node_modules node scripts/capture_submission.cjs
```

No deploy was performed. `render.yaml` starts the API with Uvicorn. The existing
repository-root Vercel build copies `frontend/`, sanitized GeoJSON, and static PNGs
into `site/`. Set `frontend/config.js` to the Render URL and configure Render CORS.
No S3, hosted database, map token, or satellite processing on the server is used.
Live browser/latency/accessibility checks, GIS review, usability reviews, and the
course's final report/poster/presentation remain outstanding.

The cleanup removed retired model/forecast experiments, the standalone Research
page implementation, placeholder portfolio exports, unused overlay variants, and
model-only dependencies and database columns. `research.html` is only a small
redirect for existing links. Current evidence and its generation scripts remain
in `submission/` and `scripts/`; raw rasters and scene provenance remain available
for reproducible measurements. `venv/` and `site/` are ignored local runtime/build
folders, not source to commit.
