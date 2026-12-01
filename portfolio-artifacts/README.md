# ThermoServer portfolio artifacts

These files document this checkout. Existing evidence is copied unchanged; newly
rendered figures use existing measurements or the explicitly labeled UI formula.
Architecture diagram excluded as requested. No pipeline, model, API, or deployment
was implemented as part of packaging the evidence.

| Requested artifact | Files to insert | Status / caption |
| --- | --- | --- |
| 1B satellite code + early heatmap | `1B-satellite-code.png`, `1B-satellite-processing.py`, `1B-summer-2024-heatmap.png` | Actual code excerpt and existing 2024 summer composite. Supporting scene-selection excerpt is separate. |
| 1B yearly evidence | `1B-yearly-contact-sheet.png`, `1B-scene-summary.txt` | Existing 2008–2026 summer composites and scene provenance. |
| 2A campus rings | `2A-campus-buffer-rings.png`, `2A-buffer-rings-before-after.png` | Existing zone figures; C is clipped to the valley floor. |
| 2A control classes | `2A-control-zone-ndvi-split.png`, `2A-control-classification.py` | Newly rendered from existing 2024 rasters and zones. Current masks use NDVI <0.30 for C1 and ≥0.50 for C2; middle pixels are excluded from those subgroups. |
| 2B schema | `2B-planned-schema.png`, `2B-planned-schema.sql` | Design from AGENTS.md, explicitly labeled planned. No database exists. |
| 2B actual data | `2B-current-metrics.json`, `2B-measured-zone-temperatures.csv`, `2B-measured-zone-history.png` | Actual precomputed zone means, currently served as static JSON. CSV deltas are calculated from the saved means. |
| 3A model accuracy + code | Unavailable. `3A-placeholder-curves.png` and `3A-placeholder-formula.js` are labeled alternatives. | The UI uses an exponential formula, not Random Forest. No fitted/measured decay comparison or validation score exists. |
| 4A API docs/tests | `4A-api-status.txt` | Unavailable: backend/main.py is empty; no endpoint tests exist. |
| 4B interactive map | `4B-map-2024-campus-drawer.png`, `4B-map-2015.png`, `4B-map-2026.png` | Actual localhost UI; never labeled a verified live deployment. Captured separately with the browser script. |
| 4B swipe tool | Unavailable | No swipe control is implemented. Separate 2015/2026 screenshots may be used as a year comparison. |
| 4B expansion sliders | `4B-simulator-75-acres-placeholder.png`, `4B-simulator-150-acres-placeholder.png` | Existing placeholder UI, not a validated model. |
| Class feedback revision | `4B-info-bubble.png` | Local dashboard now uses text 1 pt larger, white text, and clickable info bubbles. |

## Class feedback incorporated

Class feedback highlighted readability and the need for clearer explanations.
I increased dashboard text sizes by 1 pt, changed interface and chart-label text
to white, and added info bubbles explaining temperature classes, spatial
autocorrelation, comparison zones, chart values, and the placeholder forecast.
The bubbles support mouse, keyboard, and touch interaction. These changes are
implemented locally; this package does not verify a deployed update.

## Suggested replacement portfolio text

### 1. Gathering summer satellite data
ThermoServer processes satellite imagery offline in Python and serves precomputed
results through a static browser interface. The current pipeline covers summers
2008–2026. It searches June 15–August 31, keeps up to four scenes with scene cloud
cover below 10% for Landsat 8/9, masks cloud, cirrus, and cloud shadow using QA
flags, converts surface temperature to Celsius, and calculates pixelwise median
temperature and NDVI composites. A Landsat 7 fallback can use up to six scenes.
This reduces sensitivity to individual contaminated observations; it is not a
dedicated smoke-removal algorithm and does not demonstrate smoke-free results.

### 2. Comparing campus temperatures with surrounding land
GeoPandas builds zones around the OpenStreetMap campus geometries in UTM zone
11N: a core including the campus and its 250 m buffer, a 250–1,000 m perimeter,
and a 3–5 km control ring clipped to the valley floor. Within that control ring,
low-NDVI pixels (<0.30) and high-NDVI pixels (≥0.50) provide separate comparison
groups for relatively dry and vegetated land. Current yearly zone means are
stored in metrics.json. The SQLite schema is planned.

### 3. Exploring an expansion interface
The current simulator demonstrates acreage and power controls using a placeholder
exponential distance-decay formula. Model training, validation, and a saved Random
Forest model remain future work; the displayed curve is illustrative.

### 4. Interactive map prototype
MapLibre GL JS displays precomputed PNG temperature classes over Esri satellite
imagery. Users can select summers from 2008–2026, toggle zone outlines, inspect
campus charts built with Chart.js, and explore the placeholder expansion controls.
The frontend reads GeoJSON and JSON files directly and uses custom CSS. The
FastAPI backend and split-screen swipe comparison remain unimplemented.

## Claims to remove or qualify

- No benchmark evidence supports map load <3 s, history reads <15 ms, forecasts
  <100 ms, or zero lag. No recorded server out-of-memory experiment is present.
- QA cloud masking and median compositing do not prove removal of smoke or all
  atmospheric noise. The maps show land surface temperature associations, not a
  causal attribution to data centers.
- 2015–2026 is 12 summers; the implemented public timeline is 19 summers,
  2008–2026. Use those dates instead of “10-year” when describing this checkout.
- No comparison with a linear model or evidence of a 250–600 m fence-line drop
  is implemented. No Random Forest accuracy or inference-time result exists.
- The real geometry filename is facilities_quincy.geojson; the current dataset
  filename is metrics.json. thermal_metrics.db and quincy_campuses.geojson are
  not present.
- No API tests establish a 15–55 °C bound. The project guide specifies a different
  planned test bound (-10 to 65 °C); neither should be described as a passed test.
- The frontend uses custom CSS, Chart.js, and an Esri basemap. Tailwind and the
  swipe control are not implemented.
- In the existing UI, the year slider updates map colors and campus marker values;
  the drawer's summary statistics continue to show the latest year (2026), and
  its charts show the historical series. Screenshots preserve that behavior.

## Reproduce

Run `venv/bin/python scripts/package_portfolio_artifacts.py` from the repository
root. `manifest.json` records packaged file hashes and the source commit.
Screenshots are produced by `scripts/capture_portfolio_screenshots.cjs`, using
Playwright with the installed Google Chrome. Its browser report records page
errors and failed requests. Re-run packaging after capture to refresh the gallery
and manifest. Screenshots do not benchmark load times or validate forecasts.
