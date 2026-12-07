# ThermoServer — observed data submission

**Working locally; deployment and final validation pending.**

The map and API display satellite-derived observations for four Quincy
campuses across 2008–2026: 304 zone-statistic records and 608 measured distance-ring
averages. Campus area is calculated from mapped OSM geometry and labeled as such.
Scene counts, dates, NDVI thresholds, and temperature comparisons come from saved
source data. The static fallback and API use the same measured statistics.

Forecasts, simulator controls, power estimates, unsupported utility percentages,
supplied campus acreage, and commissioning figures were removed under the user's
latest instruction. No prediction endpoint or fitted curve is used. The retired model/UI experiments and old placeholder portfolio exports were
removed from the codebase. This package contains the current observed-data app.

| Current evidence | File |
| --- | --- |
| Per-campus Research tab, records & evidence gaps | `../frontend/campus-research.js`, `../frontend/research-sources.json` |
| Research UI checks | `evidence/research_report.json`, `evidence/campus_research_desktop.png`, `evidence/campus_research_phone.png` |
| Audit and all remaining work | `../PROJECT_STATUS.md` |
| Local setup and processing commands | `../README.md` |
| Satellite map and measured annual analytics | `evidence/map_2024_analytics.png` |
| Historical year views | `evidence/map_2008.png`, `evidence/map_2015.png`, `evidence/map_2026.png` |
| Actual measured distance rings | `evidence/measured_distance_rings.png`, `evidence/measured_distance_response.json` |
| Three observed-data GET routes | `evidence/swagger_routes.png` |
| Browser audit and responsive results | `evidence/observations_report.json`, `evidence/browser_report.json`, `evidence/responsive_results.txt` |
| Research accessibility report | `evidence/research_lighthouse.report.html`, `evidence/research_lighthouse.report.json` |
| Local accessibility report | `evidence/lighthouse_score.png`, `evidence/lighthouse.report.html`, `evidence/lighthouse.report.json` |
| Actual Microsoft zone history | `../data/overlays/msft_zones_2015_2026.png` |
| Database extract and processing transcript | `../data/overlays/metrics_2024.txt`, `../data/overlays/metrics_build_summary.txt` |
| Test transcript | `../data/overlays/pytest_results.txt` |

Current composites use selected scenes; a full all-eligible-scene rebuild remains
outstanding. NDVI reference groups are vegetation proxies, not verified land-use
labels. These are land surface temperatures and associations, not air temperature
or proof of causal campus warming. Live hosting, cross-browser verification, GIS
review, human usability reviews, and final course materials remain outstanding.

The full ZIP includes raw GeoTIFF inputs for offline rebuilding; the compact ZIP
runs the saved application but omits raw inputs and most yearly previews. Browser
libraries and satellite background tiles still require internet access.

The per-campus Research tab adds selected official records and clearly labeled operator
statements, with source dates and links checked December 7, 2026. Capacity claims
are not used as measured consumption. The “What’s next” section has been removed.
