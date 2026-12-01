"""Package portfolio evidence from existing files without changing the application.

Run with venv/bin/python scripts/package_portfolio_artifacts.py.
Browser screenshots, when available, are captured separately.
"""
from pathlib import Path
import ast
import csv
import hashlib
import json
import os
import shutil

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "portfolio-artifacts"
os.environ.setdefault("MPLCONFIGDIR", str(ROOT / ".mplconfig"))
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


def control_zone_figure():
    import geopandas as gpd
    import rasterio
    from rasterio.features import geometry_mask
    from matplotlib.colors import ListedColormap
    from matplotlib.patches import Patch
    facilities = gpd.read_file(ROOT / "data/geojson/facilities_quincy.geojson")
    zones = gpd.read_file(ROOT / "data/geojson/zones_quincy.geojson")
    with rasterio.open(ROOT / "data/raw/lst_2024.tif") as src:
        lst, transform, crs, bounds = src.read(1), src.transform, src.crs, src.bounds
    with rasterio.open(ROOT / "data/raw/ndvi_2024.tif") as src:
        ndvi = src.read(1)
        assert src.shape == lst.shape and src.transform == transform and src.crs == crs
    campus = facilities.to_crs(crs).query("id == 'msft-columbia'")
    rings = zones.to_crs(crs).query("facility_id == 'msft-columbia'")
    control = rings.query("zone_type == 'C_control'")
    inside = ~geometry_mask(control.geometry, out_shape=lst.shape, transform=transform)
    classes = np.full(lst.shape, np.nan)
    classes[inside & np.isfinite(ndvi) & (ndvi < .3)] = 0
    classes[inside & np.isfinite(ndvi) & (ndvi >= .3) & (ndvi < .5)] = 1
    classes[inside & np.isfinite(ndvi) & (ndvi >= .5)] = 2
    extent = (bounds.left, bounds.right, bounds.bottom, bounds.top)
    fig, axes = plt.subplots(1,2,figsize=(13,6.6))
    image = axes[0].imshow(lst, extent=extent, cmap="inferno", vmin=25, vmax=60, interpolation="nearest")
    axes[1].imshow(classes, extent=extent, cmap=ListedColormap(["#9b7246", "#d1d5db", "#159872"]), vmin=-.5, vmax=2.5, interpolation="nearest")
    box = rings.total_bounds
    for ax in axes:
        for zone, color in [("A_core", "#e4572e"),("B_perimeter", "#d8a213"),("C_control", "#3785c4")]:
            rings[rings.zone_type == zone].boundary.plot(ax=ax, color=color, linewidth=1)
        campus.boundary.plot(ax=ax, color="black", linewidth=1.5)
        ax.set_xlim(box[0]-200, box[2]+200)
        ax.set_ylim(box[1]-200, box[3]+200)
        ax.set_xticks([])
        ax.set_yticks([])
        ax.plot([box[0]+200,box[0]+1200],[box[1]+350]*2,color="black",linewidth=3)
        ax.text(box[0]+700,box[1]+450,"1 km",ha="center",fontsize=8)
    axes[0].set_title("2024 summer median surface temperature")
    fig.colorbar(image,ax=axes[0],label="Land surface temperature (°C)",shrink=.72)
    axes[1].set_title("Same outer ring, split using 2024 NDVI")
    axes[1].legend(handles=[Patch(color="#9b7246",label="C1: NDVI <0.30"),Patch(color="#d1d5db",label="0.30–0.50: excluded from C1/C2"),Patch(color="#159872",label="C2: NDVI ≥0.50")],loc="lower center",fontsize=8)
    fig.suptitle("Microsoft Columbia Center — campus, buffers, and control pixels")
    fig.text(.04,.02,"Black: campus · Red: 0–250 m · Gold: 250–1,000 m · Blue: 3–5 km, valley-clipped. NDVI groups are vegetation proxies.",fontsize=8)
    fig.tight_layout(rect=(0,.05,1,.96))
    fig.savefig(OUT / "2A-control-zone-ndvi-split.png",dpi=180)
    plt.close(fig)


def excerpt(path, names):
    source = (ROOT / path).read_text()
    lines = source.splitlines()
    tree = ast.parse(source)
    chunks = []
    for node in tree.body:
        identifiers = [node.name] if isinstance(node, (ast.FunctionDef, ast.ClassDef)) else []
        if isinstance(node, ast.Assign):
            identifiers = [n.id for target in node.targets for n in ast.walk(target) if isinstance(n, ast.Name)]
        if set(identifiers) & set(names):
            chunks.append("\n".join(lines[node.lineno - 1:node.end_lineno]))
    return f"# Excerpt from {path}; supporting imports/helpers omitted.\n\n" + "\n\n".join(chunks) + "\n"


def code_image(code, destination, title):
    lines = code.splitlines()
    fig = plt.figure(figsize=(12, max(3, len(lines) * .19 + 1)), facecolor="#111827")
    fig.text(.04, .97, title, va="top", color="#fb923c", fontsize=13)
    fig.text(.04, .91, code, va="top", color="#e2e8f0", family="monospace", fontsize=8)
    fig.savefig(OUT / destination, dpi=160, facecolor=fig.get_facecolor(), bbox_inches="tight", pad_inches=.3)
    plt.close(fig)


def main():
    OUT.mkdir(exist_ok=True)
    copies = {
        "data/overlays/quincy_2024_preview.png": "1B-summer-2024-heatmap.png",
        "data/overlays/yearly_contact_sheet.png": "1B-yearly-contact-sheet.png",
        "data/overlays/yearly_scene_summary.txt": "1B-scene-summary.txt",
        "data/overlays/zones_on_2024.png": "2A-campus-buffer-rings.png",
        "data/overlays/buffer_rings_before_after.png": "2A-buffer-rings-before-after.png",
        "data/overlays/standard_deviation_and_grouped_barchart.png": "2A-temperature-comparisons.png",
        "data/geojson/facilities_quincy.geojson": "campus-boundaries.geojson",
        "data/geojson/zones_quincy.geojson": "measurement-zones.geojson",
        "frontend/metrics.json": "2B-current-metrics.json",
    }
    for source, target in copies.items():
        shutil.copy2(ROOT / source, OUT / target)
    control_zone_figure()
    satellite = excerpt("pipeline/fetch_landsat.py", ["ST_SCALE", "SR_SCALE", "KELVIN", "QA_CLOUD_MASK", "scene_arrays", "median_stack"])
    (OUT / "1B-satellite-processing.py").write_text(satellite)
    (OUT / "1B-scene-selection.py").write_text(excerpt("pipeline/fetch_landsat.py", ["MAX_CLOUD_COVER", "MAX_SCENES", "find_scenes"]))
    code_image(satellite, "1B-satellite-code.png", "Landsat surface temperature, QA masking, and summer median")
    (OUT / "2A-buffer-generation.py").write_text(excerpt("pipeline/compute_buffers.py", ["build_zones"]))
    (OUT / "2A-control-classification.py").write_text(excerpt("pipeline/export_map_assets.py", ["NDVI_RANGELAND", "NDVI_CROPLAND", "zone_means"]))
    agents = (ROOT / "AGENTS.md").read_text()
    schema = agents.split("```sql\n", 1)[1].split("```", 1)[0]
    (OUT / "2B-planned-schema.sql").write_text("-- PLANNED schema from AGENTS.md; no SQLite database is implemented.\n" + schema)
    code_image(schema, "2B-planned-schema.png", "Planned SQLite schema — specified in AGENTS.md; not implemented")
    js = (ROOT / "frontend/app.js").read_text()
    formula = js[js.index("function draftCurve("):js.index("\nfunction ring(")].strip()
    (OUT / "3A-placeholder-formula.js").write_text("// Existing UI placeholder; not a trained or validated prediction.\n" + formula + "\n")

    metrics = json.loads((ROOT / "frontend/metrics.json").read_text())
    years = metrics["years"]
    with (OUT / "2B-measured-zone-temperatures.csv").open("w") as handle:
        writer = csv.writer(handle)
        writer.writerow(["facility_id", "year", "zone_type", "mean_surface_temp_c", "delta_vs_c2_cropland_c"])
        for facility, record in metrics["facilities"].items():
            for i, year in enumerate(years):
                for zone, values in record["series"].items():
                    writer.writerow([facility, year, zone, values[i], round(values[i] - record["series"]["C2_cropland"][i], 2)])
    fig, ax = plt.subplots(figsize=(10, 5.5))
    for key, label, color in [("A_core", "A: campus + 0–250 m", "#dc562e"), ("B_perimeter", "B: 250–1,000 m", "#c5911b"), ("C1_rangeland", "C1: low NDVI (<0.30)", "#8c6d46"), ("C2_cropland", "C2: high NDVI (≥0.50)", "#159872")]:
        ax.plot(years, metrics["facilities"]["msft-columbia"]["series"][key], label=label, color=color, marker=".")
    ax.set(xlabel="Summer", ylabel="Mean land surface temperature (°C)", title="Microsoft Columbia Center — measured zone temperatures")
    ax.legend(ncol=2, fontsize=9)
    ax.grid(alpha=.15)
    fig.text(.1, .01, "Source: frontend/metrics.json. Precomputed means; these observations do not establish causation.", fontsize=8)
    fig.tight_layout(rect=(0,.04,1,1))
    fig.savefig(OUT / "2B-measured-zone-history.png", dpi=180)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(10, 5))
    distances = np.array([0,100,250,500,750,1000,1500,2000,3000,5000])
    for acres in [75,150]:
        peak = 5 + (acres - 70) * .035 + (120 - 100) * .008
        temps = np.maximum(0, peak * np.exp(-distances / (400 + acres * 6)))
        ax.plot(distances, temps, marker="o", label=f"{acres} acres; 120 MW")
    ax.set(xlabel="Distance (m)", ylabel="Illustrative °C above cropland", title="Existing simulator placeholder — untrained formula")
    ax.legend()
    ax.grid(alpha=.15)
    fig.text(.1, .01, "Reproduces frontend/app.js draftCurve(). No measured fit, R², RMSE, or forecast accuracy is available.", fontsize=8)
    fig.tight_layout(rect=(0,.05,1,1))
    fig.savefig(OUT / "3A-placeholder-curves.png", dpi=180)
    plt.close(fig)
    (OUT / "4A-api-status.txt").write_text("Artifact 4A is unavailable in this checkout.\nbackend/main.py is empty (0 bytes).\nNo FastAPI routes, endpoint tests, Swagger response, SQLite database,\nmodel training script, or saved joblib model are present.\npipeline/test_stac.py is a catalog query utility, not an API test suite.\nNo endpoint test run or timing benchmark is claimed.\n")

    (OUT / "README.md").write_text('''# ThermoServer portfolio artifacts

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
''')
    # Local gallery works without a server or external dependencies.
    import html
    cards = []
    for path in sorted(OUT.glob("*.png")):
        label = html.escape(path.name)
        cards.append(f'<figure><a href="{label}"><img src="{label}" alt="{label}" loading="lazy"></a><figcaption>{label}</figcaption></figure>')
    (OUT / "index.html").write_text('<!doctype html><html lang="en"><meta charset="utf-8"><title>ThermoServer portfolio evidence</title><style>body{font:16px system-ui;max-width:1200px;margin:40px auto;padding:20px;background:#f1f5f9;color:#172033}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:24px}figure{margin:0;background:white;padding:16px;border-radius:12px}img{width:100%;height:330px;object-fit:contain}figcaption{margin-top:12px;overflow-wrap:anywhere}</style><h1>ThermoServer portfolio evidence</h1><p>Actual repository artifacts and clearly labeled planned/placeholder material. Read <a href="README.md">README.md</a> for captions, missing artifacts, and corrected portfolio wording.</p><main>' + ''.join(cards) + '</main></html>')
    import subprocess
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    manifest = {"source_commit": commit, "source_note": "Includes working-tree source files; hashes below identify packaged outputs.", "files": {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(OUT.iterdir()) if p.is_file() and p.name != "manifest.json"}}
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Packaged {len(manifest['files'])} files in {OUT}")


if __name__ == "__main__":
    main()
