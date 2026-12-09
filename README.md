# ThermoServer

**An interactive map of summer surface temperatures around four data center campuses in Quincy, Washington.** This University of Washington Bothell capstone uses Landsat imagery from 2015–2026 to explore how campus temperatures compare with nearby irrigated cropland and dry rangeland.

![Twelve annual Landsat surface-temperature maps for Quincy, Washington, from 2015 to 2026](data/overlays/yearly_contact_sheet.png)

*Summer median land surface temperatures from Landsat 8 and 9.*

## Explore the dashboard

- Use the **year slider** to view each summer from 2015 through 2026.
- Select a **campus** (Microsoft, Vantage, Sabey, or H5) to compare its core temperature with irrigated cropland and dry rangeland over time.
- Toggle the **distance zones** to see the campus core (0–250 m), perimeter (250 m–1 km), and comparison area (3–5 km).
- Change **acreage and power** in the what-if panel to see how an illustrative temperature curve changes with distance. The panel uses a draft formula with no trained model.

## Run locally

From a terminal with Python 3 installed:

```bash
git clone https://github.com/ikap22/ThermoServer.git
cd ThermoServer
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000/frontend/](http://localhost:8000/frontend/). Serve the repository root so the browser can also load the map assets in `data/`. The repository includes the processed data. An internet connection is needed for the basemap and browser libraries.

## How it works

| Component | What it does |
| --- | --- |
| [Landsat processing](pipeline/fetch_landsat.py) | Retrieves up to four low-cloud Landsat scenes per summer from Microsoft Planetary Computer, masks cloud and shadow pixels, and calculates per-pixel summer medians for surface temperature and vegetation greenness (NDVI). |
| [Campus geometry](pipeline/compute_buffers.py) | Uses OpenStreetMap campus boundaries to build distance zones and clips the outer comparison zone to the valley. |
| [Map asset export](pipeline/export_map_assets.py) | Exports annual temperature overlays on a fixed color scale and calculates mean temperatures by campus and zone. NDVI thresholds identify the two comparison groups within the outer zone. |
| [Browser dashboard](frontend/index.html) | Loads precomputed PNG, GeoJSON, and JSON files. MapLibre GL displays the map, and Chart.js displays temperature trends and the what-if curve. |

The Python pipeline uses Rasterio, GeoPandas, and NumPy. It runs separately from the browser, so exploring the map requires only a static file server.

## Rebuild the map data

The commands below fetch the source imagery and regenerate the dashboard assets. Run them from the repository root.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python pipeline/fetch_landsat.py --year all
python pipeline/compute_buffers.py
python pipeline/export_map_assets.py
```

See the [scene inventory](data/overlays/yearly_scene_summary.txt) for acquisition dates and cloud-cover percentages.

## Interpreting the results

Landsat measures land surface temperature in this project. The campus comparisons are observational, and differences in irrigation, vegetation, and land cover limit what can be attributed to the data centers.
