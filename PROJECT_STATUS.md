# ThermoServer status — December 7, 2026

The map and API publish **satellite-derived observations**. The campus Research tab adds
source-linked official records and explicitly labeled operator statements.
This user instruction supersedes the earlier model/simulator requirements.
The satellite basemap and 2008–2026 timeline remain intact.

## Research integrated into the campus drawer

Under the user's December 7 correction, research is attached to each campus
rather than a separate page. Click a polygon or marker and use its Measurements
or Research tab. Research includes that campus's selected-year findings, primary
records, operator statements, evidence gaps, and sources.
The “What’s next” section was removed at the user’s request. Old research URLs redirect to the
appropriate campus drawer and year. Keyboard tabs and measurement-chart resizing
are supported. Optional spatial diagnostics remain collapsed on the map.

Campus selection now remains disabled while the map initializes. A slow bounds
request previously allowed selecting a campus before its marker existed, causing
an exception and leaving the drawer closed. Bounds load with the initial data;
selection is enabled only after all campus markers are installed. A regression
check delays that request and then verifies H5's Measurements and Research tabs.
Setup failures show a visible status instead of an apparently working selector.

Mapped campuses are highlighted with cyan outlines and a dark halo above heat
overlays; selection changes the outline and marker to yellow. Temperature values
and raster colors are unchanged. The highlight key explicitly describes geometry.

Primary sources were checked December 7. Operator statements (including capacity)
remain distinct from actual consumption. Permit authorizations are not proof of
actual emissions or current compliance. H5's records describing 2007 equipment
illustrate why 2008 cannot automatically be treated as pre-development. Research
is a selected source snapshot, independent of Brockovich's public-reporting site.

## Removed from the public app and current hand-in

- Fitted-model explorer, acreage simulator, forecasts, and `/api/forecast`.
  A trained model output is not an observed measurement, even when its inputs
  include real satellite data. Retired experiments have been removed from the codebase.
- Estimated campus power (120/89/180/40 MW) and utility percentages (37%/85%).
  Those values were removed from the map/API when no source was supplied. The new
  Research tab includes only specifically cited capacity statements, labeled as
  operator reporting rather than measured usage.
- Supplied campus acreage and commissioning-year attributes. Public GeoJSON and
  the primary campus geometry file now contain sourced identity, mapped geometry,
  and calculated mapped area. Rebuilding distance samples calculates acreage from
  geometry instead of importing those unsupported numbers.
- The older static JSON fallback using a different C1 cutoff. Both online and
  offline views now use identical exported SQLite statistics.
- Smoothed historical lines and truncated bar baselines. Charts show individual
  observed summer values; bar axes begin at 0°C.
- Land-use claims implying C1/C2 were independently verified rangeland or irrigated
  farmland. They are labeled low/high-NDVI reference groups with their actual cuts.

## Retained and verified

| Item | Evidence |
| --- | --- |
| Four OSM-derived mapped campus polygons | `data/geojson/facilities_quincy.geojson`; all valid, with recorded OSM names/source |
| Calculated mapped areas | Microsoft 71.15 acres; Vantage 65.81; Sabey 99.17; H5 62.41; calculated in EPSG:32611, not asserted as verified property areas |
| Summer statistics, 2008–2026 | 304 SQLite rows for A/B/C1/C2; temperature mean/median, mean NDVI, measured differences |
| Distance profiles | 608 actual raster ring averages, eight 250 m rings per campus/year, with valid-cell counts |
| Masks and provenance | Actual yearly C1/C2 NDVI thresholds, scene IDs/dates/cloud percentages, saved raw rasters |
| Static/API consistency | Exported JSON values checked against SQLite for all campuses and years |
| Spatial statistics | Moran's I, 199-permutation p-values, and threshold-based neighbor patches recomputed for all 19 summers |
| Heat maps | Derived from saved LST rasters and the measured C2 references; satellite background is contemporary imagery |
| API | Three GET routes: facilities, timeseries, measured distance profiles; no model loaded or forecast route |
| Browser verification | Campus/year charts checked against the exported data, including API-unavailable fallback and phone layout |

The map colors use the mean of the four campus C2 means. Marker and drawer
differences use that campus's C2 mean. Both are calculated quantities; neither
shows causal heat attributable to a campus. NDVI is a vegetation proxy. Historical
values use current mapped boundaries, including before construction. The 2022
full-extent raster contains a 65.27°C pixel outside the sampled zones; no raw
values were clipped to hide that observation.

## Remaining work and how to finish

1. **All-scene imagery rerun.** Existing composites use selected scenes, capped at
   four for most years and six for Landsat 7. The corrected modern search keeps
   all qualifying clear Landsat 8/9 scenes; run `fetch_landsat.py --year all --force`,
   then the local rebuild commands in README. Refresh all evidence after a rerun.
2. **GIS validation.** Review the campus boundaries, clipped controls, NDVI cuts,
   and differing sensor resolutions. OSM polygon areas are calculated correctly
   but are not independently verified campus property acreage. Campus reference
   areas overlap. QA masking/median compositing does not prove smoke-free imagery.
3. **Deployment.** Review/commit/push, connect Render and Vercel, set the API URL
   in `frontend/config.js`, and set `CORS_ORIGINS`. Existing configuration uses
   repository-root Vercel build to copy sanitized assets into `site/`. No account
   connection, push, or deployment was performed during this cleanup.
4. **Live verification.** Test Chrome, Firefox, Safari, tablet layout, API latency,
   and Lighthouse on the deployed URL. Current checks are local, not live proof.
5. **Human reviews and final submission.** Confirm the scheduled GIS, stakeholder,
   software engineer, and code reviews from your own notes; perform usability
   observation and record actual results. Finish the required report, poster,
   and presentation. Check the original course rubric, which is not in this repo.
6. **Original model/forecast deliverable.** Intentionally removed from the public
   project under the latest measured-data-only instruction. It must not be marked
   as a finished measured-data feature in the course report. Any future forecast
   would require source-verified inputs and separate validation.
7. **Optional swipe.** Cut from the current scope. The 19-year slider remains
   available; a swipe comparison can be future work.

## Current verification

33 tests pass in `pytest tests`. Test transcript: `data/overlays/pytest_results.txt`.
The browser audit verifies no unsupported figures or prediction controls, exact
matches to all four campuses' history/distance observations, sanitized public
GeoJSON, no forecast endpoint, offline measurement fallback, and phone layout.
`submission/evidence/` contains current captures and accessibility reports.
The December 7 cleanup removed retired model experiments/UI screenshots, the old
standalone Research implementation, placeholder portfolio exports and their
packaging scripts, unused map variants, duplicate public overlays, the early STAC
probe, and obsolete model dependencies. Model-only NDVI/acreage columns and their
preparation code were removed from the auxiliary database tables. Actual thermal
statistics, ring observations, NDVI cuts, raster inputs, current evidence, and
source-linked research are retained. There is one map export path using the same
C2 means as the measurements API.
