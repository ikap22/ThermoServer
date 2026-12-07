Chart.defaults.color = "#fff";
Chart.defaults.font.size = 12 + 4 / 3; // 1 pt equals 4/3 CSS px.

const SHORT_NAME = {
  "msft-columbia": "Microsoft Columbia Center",
  "vantage-quincy": "Vantage Quincy",
  "sabey-sdc": "Sabey SDC",
  "h5-quincy": "H5 Data Centers",
};

// Locally the page is served from /frontend/, so maps live one folder up.
// On Vercel the page is the site root and those same files sit beside it.
function asset(path) {
  const prefix = window.location.pathname.includes("/frontend/") ? ".." : ".";
  return `${prefix}/${path}`;
}

const yearInput = document.getElementById("year");
const yearLabel = document.getElementById("year-label");
const initialParams = new URLSearchParams(location.search);
const requestedYear = Number(initialParams.get("year"));
if (Number.isInteger(requestedYear) && requestedYear >= 2008 && requestedYear <= 2026) {
  yearInput.value = String(requestedYear);
  yearLabel.textContent = String(requestedYear);
}
const drawer = document.getElementById("drawer");
const controls = document.getElementById("controls");
const controlsToggle = document.getElementById("controls-toggle");
const campusSelect = document.getElementById("campus-select");
const mobileLayout = window.matchMedia("(max-width: 900px)");

let metrics = null;
let heatBounds = null;
let spatial = null;
const heatYear = {};
let selectedId = null;
let campusPanel = "measurements";
let historyChart = null;
let distanceChart = null;
let distanceRequest = 0;
let groupedChart = null;
let campusBarChart = null;

const BAR_YEARS = [2016, 2020, 2024];
const BAR_ORDER = ["msft-columbia", "vantage-quincy", "sabey-sdc", "h5-quincy"];
const BAR_LABEL = {
  "msft-columbia": "Microsoft",
  "vantage-quincy": "Vantage",
  "sabey-sdc": "Sabey",
  "h5-quincy": "H5",
};
const BAR_COLOR = {
  "msft-columbia": "#4C78A8",
  "vantage-quincy": "#F58518",
  "sabey-sdc": "#E45756",
  "h5-quincy": "#54A24B",
};
let campusesCache = null;
const markers = {};

const map = new maplibregl.Map({
  container: "map",
  style: {
    version: 8,
    sources: {
      satellite: {
        type: "raster",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
        attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community",
      },
    },
    layers: [{ id: "satellite", type: "raster", source: "satellite" }],
  },
  center: [-119.838, 47.243],
  zoom: 12.6,
});

map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

const apiUrl = path => `${(window.THERMO_API_BASE || "").replace(/\/$/, "")}${path}`;
async function getJSON(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}

function drawMeasuredDistance(samples, year, source) {
  distanceChart.data.labels = samples.map(row => `${row.inner_radius_m}–${row.outer_radius_m} m`);
  distanceChart.data.datasets[0].data = samples.map(row => row.mean_surface_temp_c);
  distanceChart.data.datasets[0].pixelCounts = samples.map(row => row.pixel_count);
  distanceChart.data.datasets[1].data = samples.map(row => row.baseline_temp_c);
  distanceChart.update("none");
  document.getElementById("distance-status").textContent = `${year}: ${samples.length} observed rings · ${source}. The first ring includes the mapped campus polygon.`;
}

async function updateMeasuredDistance() {
  if (!selectedId || !distanceChart) return;
  const version = ++distanceRequest;
  const id = selectedId;
  const year = Number(yearInput.value);
  const saved = metrics.facilities[id].distance_by_year[String(year)];
  if (saved) drawMeasuredDistance(saved, year, "saved raster statistics");
  try {
    const result = await getJSON(apiUrl(`/api/facilities/${id}/distance?year=${year}`));
    if (version === distanceRequest && selectedId === id) drawMeasuredDistance(result.samples, year, "SQLite measurements");
  } catch (error) {
    if (version === distanceRequest && !saved) {
      drawMeasuredDistance([], year, "no measured samples available");
    }
  }
}

function centroid(feature) {
  const ringCoords = feature.geometry.coordinates[0];
  let lon = 0;
  let lat = 0;
  ringCoords.forEach(([x, y]) => {
    lon += x;
    lat += y;
  });
  return [lon / ringCoords.length, lat / ringCoords.length];
}

function subtract(left, right) {
  return left.map((value, index) => (
    value == null || right[index] == null ? null : +(value - right[index]).toFixed(2)
  ));
}

function meanDivergence() {
  const ids = Object.keys(metrics.facilities);
  return metrics.years.map((_, index) => {
    const values = ids.map((id) => {
      const series = metrics.facilities[id].series;
      return series.A_core[index] - series.C2_cropland[index];
    });
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  });
}

function drawSpark(values) {
  const svg = document.getElementById("spark");
  const width = 220;
  const height = 64;
  const min = Math.min(...values) - 0.4;
  const max = Math.max(...values) + 0.4;
  const points = values.map((value, index) => {
    const x = 4 + (index / (values.length - 1)) * (width - 8);
    const y = height - 8 - ((value - min) / (max - min)) * (height - 16);
    return `${x},${y}`;
  }).join(" ");
  svg.innerHTML = `<polyline points="${points}" fill="none" stroke="#fb923c" stroke-width="2" />`;
}

function yearValue(facilityId, key, year) {
  const years = metrics.years;
  const values = facilityId
    ? metrics.facilities[facilityId].series[key]
    : BAR_ORDER.map((id) => metrics.facilities[id].series[key][years.indexOf(year)]);
  if (!facilityId) return values.reduce((sum, value) => sum + value, 0) / values.length;
  return values[years.indexOf(year)];
}

function barOptions(showLegend = true) {
  return {
    color: "#fff",
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: showLegend, position: "bottom", labels: { boxWidth: 10, color: "#fff", font: { size: 10 + 4 / 3 } } } },
    scales: {
      x: { ticks: { color: "#fff" }, grid: { display: false } },
      y: {
        min: 0,
        max: 65,
        ticks: { color: "#fff" },
        grid: { color: "rgba(255,255,255,0.06)" },
        title: { display: true, text: "Mean ground temperature (°C)", color: "#fff" },
      },
    },
  };
}

function chartTheme() {
  return {
    color: "#fff",
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: "bottom", labels: { boxWidth: 12, color: "#fff" } } },
    scales: {
      x: { ticks: { color: "#fff", maxTicksLimit: 6 }, grid: { color: "rgba(255,255,255,0.06)" } },
      y: { min: -2, max: 16, ticks: { color: "#fff" }, grid: { color: "rgba(255,255,255,0.06)" }, title: { display: true, text: "Temperature difference (°C)", color: "#fff" } },
    },
  };
}

function updateCampusSummary() {
  if (!selectedId) return;
  const series = metrics.facilities[selectedId].series;
  const index = metrics.years.indexOf(Number(yearInput.value));
  const delta = series.A_core[index] - series.C2_cropland[index];
  const cuts = metrics.facilities[selectedId].ndvi_thresholds_by_year[String(yearInput.value)];
  document.getElementById("stat-ndvi").textContent = `Reference masks: C1 NDVI < ${cuts.c1_ndvi_threshold.toFixed(2)}; C2 NDVI ≥ ${cuts.c2_ndvi_threshold.toFixed(2)}.`;
  document.getElementById("stat-zone").textContent = `Zone A in ${yearInput.value}: ${series.A_core[index].toFixed(1)}°C.`;
  document.getElementById("stat-crop").textContent = `Versus C2 high NDVI: +${delta.toFixed(1)}°C (+${(delta * 1.8).toFixed(1)}°F).`;
  document.getElementById("stat-range").textContent = `Versus low-NDVI reference: ${(series.A_core[index] - series.C1_rangeland[index]).toFixed(1)}°C.`;
}

function setCampusPanel(name) {
  campusPanel = name === "research" ? "research" : "measurements";
  for (const panel of ["measurements", "research"]) {
    const active = panel === campusPanel;
    const tab = document.getElementById(`${panel}-tab`);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(`campus-${panel}`).hidden = !active;
  }
  if (campusPanel === "measurements") {
    requestAnimationFrame(() => {
      if (campusPanel !== "measurements") return;
      historyChart?.resize(); campusBarChart?.resize(); distanceChart?.resize();
    });
  }
}
function updateCampusResearch() {
  if (!selectedId) return;
  window.CampusResearch.render(document.getElementById("campus-research"), selectedId,
    metrics.facilities[selectedId], Number(yearInput.value), metrics.years);
}
for (const name of ["measurements", "research"]) {
  const tab = document.getElementById(`${name}-tab`);
  tab.addEventListener("click", () => setCampusPanel(name));
  tab.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const target = event.key === "Home" ? "measurements" : event.key === "End" ? "research" : name === "research" ? "measurements" : "research";
    setCampusPanel(target); document.getElementById(`${target}-tab`).focus();
  });
}

function openCampus(feature) {
  const props = feature.properties;
  selectedId = props.id;
  campusSelect.value = props.id;
  controls.classList.remove("open");
  const record = metrics.facilities[props.id];
  const aboveCrop = gapSeries(props.id);
  const early = average(aboveCrop.slice(0, 3));
  const late = average(aboveCrop.slice(-3));

  document.getElementById("early-gap").textContent = `${early.toFixed(1)}°C`;
  document.getElementById("late-gap").textContent = `${late.toFixed(1)}°C`;
  document.getElementById("change-gap").textContent = `${(late - early) >= 0 ? "+" : ""}${(late - early).toFixed(1)}°C`;
  document.getElementById("campus-name").textContent = record.name;
  document.getElementById("campus-meta").textContent = `${record.operator} · Quincy, WA`;
  document.getElementById("stat-area").textContent = `${record.mapped_footprint_area_acres.toFixed(2)} acres`;
  historyChart.data.labels = metrics.years;
  ["A_core", "B_perimeter", "C1_rangeland", "C2_cropland"].forEach((zone, index) => {
    historyChart.data.datasets[index].data = record.series[zone];
  });
  updateCampusSummary();
  historyChart.update();

  campusesCache.features.forEach((item) => {
    const on = item.properties.id === props.id;
    map.setFeatureState({ source: "campuses", id: item.properties.id }, { selected: on });
    markers[item.properties.id].classList.toggle("selected", on);
  });
  campusBarChart.data.datasets[0].data = BAR_YEARS.map((year) => yearValue(props.id, "A_core", year));
  campusBarChart.data.datasets[1].data = BAR_YEARS.map((year) => yearValue(props.id, "C2_cropland", year));
  campusBarChart.data.datasets[2].data = BAR_YEARS.map((year) => yearValue(props.id, "C1_rangeland", year));
  campusBarChart.update();

  drawer.classList.add("open");
  drawer.scrollTop = 0;
  document.getElementById("pud").classList.remove("open");
  syncPanelAccess();
  document.getElementById("charts-toggle").hidden = true;
  historyChart.resize();
  campusBarChart.resize();
  updateMeasuredDistance();
  updateCampusResearch();
  setCampusPanel(campusPanel);
}

function closeDrawer() {
  drawer.classList.remove("open");
  document.getElementById("charts-toggle").hidden = false;
  if (selectedId && markers[selectedId]) markers[selectedId].classList.remove("selected");
  if (selectedId) map.setFeatureState({ source: "campuses", id: selectedId }, { selected: false });
  selectedId = null;
  campusSelect.value = "";
  syncPanelAccess();
}

function makeCharts() {
  const theme = chartTheme();
  groupedChart = new Chart(document.getElementById("bars"), {
    type: "bar",
    data: {
      labels: BAR_YEARS.map(String),
      datasets: [
        ...BAR_ORDER.map((id) => ({
          label: `${SHORT_NAME[id]} core`,
          data: BAR_YEARS.map((year) => yearValue(id, "A_core", year)),
          backgroundColor: BAR_COLOR[id],
        })),
        {
          label: "High-NDVI reference, 3–5 km",
          data: BAR_YEARS.map((year) => yearValue(null, "C2_cropland", year)),
          backgroundColor: "#1B9E77",
        },
        {
          label: "Low-NDVI reference, 3–5 km",
          data: BAR_YEARS.map((year) => yearValue(null, "C1_rangeland", year)),
          backgroundColor: "#8C6D46",
        },
      ],
    },
    options: barOptions(false),
  });
  campusBarChart = new Chart(document.getElementById("campus-bars"), {
    type: "bar",
    data: {
      labels: BAR_YEARS.map(String),
      datasets: [
        { label: "Campus core, 0–250 m", data: [], backgroundColor: "#E4572E" },
        { label: "Its high-NDVI reference, 3–5 km", data: [], backgroundColor: "#1B9E77" },
        { label: "Its low-NDVI reference, 3–5 km", data: [], backgroundColor: "#8C6D46" },
      ],
    },
    options: barOptions(),
  });
  historyChart = new Chart(document.getElementById("history"), {
    type: "line",
    data: {
      labels: [],
      datasets: [
        { label: "A: campus core", data: [], borderColor: "#fb923c", backgroundColor: "rgba(251,146,60,0.15)", fill: true, pointRadius: 2, borderWidth: 3, tension: 0 },
        { label: "B: neighborhood", data: [], borderColor: "#fbbf24", pointRadius: 2 },
        { label: "C1: low NDVI", data: [], borderColor: "#94a3b8", pointRadius: 2 },
        { label: "C2: high-NDVI reference", data: [], borderColor: "#38bdf8", pointRadius: 2 },
      ],
    },
    options: { ...theme, scales: { ...theme.scales, y: { ...theme.scales.y, min: 25, max: 60, title: { display: true, text: "Land surface temperature (°C)", color: "#fff" } } } },
  });
  distanceChart = new Chart(document.getElementById("distance"), {
    type: "line",
    data: { labels: [], datasets: [
      { label: "Measured ring mean", data: [], borderColor: "#fb923c", pointRadius: 3, borderWidth: 2, tension: 0 },
      { label: "C2: high-NDVI reference", data: [], borderColor: "#38bdf8", pointRadius: 0, borderDash: [5,5], tension: 0 },
    ] },
    options: { ...barOptions(), plugins: { ...barOptions().plugins, tooltip: { callbacks: {
      afterLabel: item => item.datasetIndex === 0 ? `Valid temperature pixels: ${item.dataset.pixelCounts[item.dataIndex]}` : "",
    } } } },
  });
}

function addMarkers(data) {
  data.features.forEach((feature) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "campus-pill";
    button.innerHTML = `<span class="pill-name">${SHORT_NAME[feature.properties.id] || feature.properties.name}</span><span class="pill-gap"></span>`;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      openCampus(feature);
    });
    markers[feature.properties.id] = button;
    const [lon, lat] = centroid(feature);
    new maplibregl.Marker({ element: button, anchor: "bottom" }).setLngLat([lon, lat]).addTo(map);
  });
}

async function initializeMap() {
  const [facilityData, zoneData, metricData, spatialData, boundsData] = await Promise.all([
    fetch(asset("data/geojson/facilities_quincy.geojson")).then((response) => response.json()),
    fetch(asset("data/geojson/zones_quincy.geojson")).then((response) => response.json()),
    fetch("metrics.json?v=selection-ready-1", { cache: "no-store" }).then((response) => response.json()),
    fetch("spatial.json?v=selection-ready-1", { cache: "no-store" }).then((response) => response.json()),
    getJSON("overlay_bounds.json?v=selection-ready-1"),
  ]);
  let campuses = facilityData;
  let data = metricData;
  const status = document.getElementById("api-status");
  try {
    campuses = await getJSON(apiUrl("/api/facilities"));
    const histories = await Promise.all(campuses.features.map(feature => getJSON(apiUrl(`/api/facilities/${feature.properties.id}/timeseries`))));
    data = { ...metricData, years: histories[0].years, facilities: {} };
    campuses.features.forEach((feature, index) => {
      data.facilities[feature.properties.id] = { ...metricData.facilities[feature.properties.id], ...feature.properties, series: histories[index].series };
    });
    status.textContent = "API connected · SQLite measurements, 2008–2026";
  } catch (error) {
    data = metricData;
    campuses = facilityData;
    status.textContent = "Saved SQLite measurements, 2008–2026 · API unavailable";
  }
  metrics = data;
  facilityData.features = campuses.features;
  spatial = spatialData;
  heatBounds = boundsData;
  campusesCache = facilityData;
  if (mobileLayout.matches) {
    const bounds = new maplibregl.LngLatBounds();
    facilityData.features.forEach((feature) => bounds.extend(centroid(feature)));
    map.fitBounds(bounds, { padding: { top: 70, bottom: 70, left: 80, right: 80 }, maxZoom: 13, duration: 0 });
  }
  facilityData.features.forEach((feature) => {
    const option = document.createElement("option");
    option.value = feature.properties.id;
    option.textContent = feature.properties.name;
    campusSelect.append(option);
  });
  drawSpark(meanDivergence());
  fillRise();
  makeCharts();

  const startYear = Number(yearInput.value);
  addHeatLayer("field", startYear, "visible");
  ["a", "b", "c"].forEach((part) => addHeatLayer(part, startYear, "none"));
  addHeatLayer("cluster", startYear, document.getElementById("show-cluster").checked ? "visible" : "none");
  describeSpatial(startYear);
  updateSceneReadout(startYear);

  map.addSource("zones", { type: "geojson", data: zoneData });
  [
    ["zone-c", "C_control", "#38bdf8", "none"],
    ["zone-b", "B_perimeter", "#fbbf24", "none"],
    ["zone-a", "A_core", "#fb923c", "none"],
  ].forEach(([id, zoneType, color, visibility]) => {
    map.addLayer({
      id,
      type: "line",
      source: "zones",
      filter: ["==", ["get", "zone_type"], zoneType],
      layout: { visibility },
      paint: { "line-color": color, "line-width": 2 },
    });
  });

  map.addSource("campuses", { type: "geojson", data: facilityData, promoteId: "id" });
  map.addLayer({
    id: "campuses-fill",
    type: "fill",
    source: "campuses",
    paint: {
      "fill-color": ["case", ["boolean", ["feature-state", "selected"], false], "#fde047", "#67e8f9"],
      "fill-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 0.22, 0.10],
    },
  });
  // A dark halo keeps mapped boundaries legible against every heat-map color
  // and the satellite background. These are geometry highlights, not heat data.
  map.addLayer({
    id: "campuses-halo",
    type: "line",
    source: "campuses",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: {
      "line-color": "#0b1220",
      "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 7, 6],
      "line-opacity": 0.95,
    },
  });
  map.addLayer({
    id: "campuses-line",
    type: "line",
    source: "campuses",
    paint: {
      "line-color": ["case", ["boolean", ["feature-state", "selected"], false], "#fde047", "#67e8f9"],
      "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 3.5, 2.5],
      "line-opacity": 1,
    },
  });
  addMarkers(facilityData);
  updatePills();
  campusSelect.options[0].textContent = "Select a campus…";
  campusSelect.disabled = false;
  campusSelect.setAttribute("aria-busy", "false");
  map.on("click", "campuses-fill", (event) => openCampus(event.features[0]));
  map.on("mouseenter", "campuses-fill", () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", "campuses-fill", () => { map.getCanvas().style.cursor = ""; });
  const requestedCampus = initialParams.get("campus");
  const target = facilityData.features.find(feature => feature.properties.id === requestedCampus);
  if (target) {
    openCampus(target);
    if (initialParams.get("panel") === "research") setCampusPanel("research");
  }
}

map.on("load", () => {
  initializeMap().catch(error => {
    campusSelect.disabled = true;
    campusSelect.setAttribute("aria-busy", "false");
    campusSelect.options[0].textContent = "Campuses could not load";
    document.getElementById("api-status").textContent = "Map setup failed. Reload this page to retry.";
    console.error("Campus map initialization failed", error);
  });
});

function gapSeries(id) {
  const series = metrics.facilities[id].series;
  return subtract(series.A_core, series.C2_cropland);
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function updatePills() {
  if (!metrics) return;
  const index = metrics.years.indexOf(Number(yearInput.value));
  Object.entries(markers).forEach(([id, button]) => {
    const gap = gapSeries(id)[index];
    button.querySelector(".pill-gap").textContent = `${gap.toFixed(1)}°C above C2`;
    button.setAttribute("aria-label", button.textContent);
  });
}

function fillRise() {
  const list = document.getElementById("rise-list");
  list.innerHTML = "";
  Object.keys(metrics.facilities).forEach((id) => {
    const gaps = gapSeries(id);
    const early = average(gaps.slice(0, 3));
    const late = average(gaps.slice(-3));
    const row = document.createElement("div");
    row.className = "rise-row";
    row.innerHTML = `<span>${SHORT_NAME[id]}</span><span class="now">${late.toFixed(1)}°C</span><span class="delta">${late >= early ? "+" : ""}${(late - early).toFixed(1)}°C</span>`;
    list.appendChild(row);
  });
  const caption = document.getElementById("spark-caption");
  if (caption) {
    const all = metrics.years.map((_, index) => average(Object.keys(metrics.facilities).map((id) => gapSeries(id)[index])));
    const earlyLabel = `${metrics.years[0]}–${String(metrics.years[2]).slice(2)}`;
    const lateLabel = `${metrics.years.at(-3)}–${String(metrics.years.at(-1)).slice(2)}`;
    caption.textContent = `${earlyLabel}: ${average(all.slice(0, 3)).toFixed(1)}°C above C2 → ${lateLabel}: ${average(all.slice(-3)).toFixed(1)}°C above C2`;
  }
}

const ZONE_PARTS = { a: "show-a", b: "show-b", c: "show-c" };

function heatUrl(year, part) {
  return asset(`data/overlays/clipped/quincy_${year}_${part}.png?v=class`);
}

function addHeatLayer(part, year, visibility) {
  heatYear[part] = year;
  map.addSource(`heat-${part}`, {
    type: "image",
    url: heatUrl(year, part),
    coordinates: heatBounds[String(year)],
  });
  map.addLayer({
    id: `heat-${part}`,
    type: "raster",
    source: `heat-${part}`,
    layout: { visibility },
    paint: { "raster-opacity": part === "field" ? 0.65 : 0.85 },
  });
}

function showHeat(part, year) {
  if (heatYear[part] === year) return;
  const source = map.getSource(`heat-${part}`);
  if (!source || !heatBounds[String(year)]) return;
  heatYear[part] = year;
  try {
    const pending = source.updateImage({
      url: heatUrl(year, part),
      coordinates: heatBounds[String(year)],
    });
    if (pending && typeof pending.catch === "function") pending.catch(() => {});
  } catch (error) {
    if (error.name !== "AbortError") console.error(error);
  }
}

function describeSpatial(year) {
  const row = spatial && spatial[String(year)];
  const readout = document.getElementById("spatial-readout");
  if (!row || !readout) return;
  const probability = `permutation p = ${row.p_value.toFixed(3)}`;
  readout.textContent =
    `${year}: Moran’s I is ${row.morans_i.toFixed(2)} on ${row.n_blocks.toLocaleString()} blocks (${row.block_m} m) south of 47.26°N (${probability}, 199 rearrangements). ` +
    `The mean of the four campus C2 reference means was ${row.baseline_c}°C. ` +
    `${row.hot_cluster_pct}% of valid analysis pixels form hot patches: at least 12°C above C2, with neighbors meeting that threshold. ` +
    `${row.cool_cluster_pct}% form cool patches: at least 2°C below C2, with neighbors meeting that threshold.`;
}

function updateSceneReadout(year) {
  const record = metrics?.scenes_by_year[String(year)];
  if (!record) return;
  const clouds = record.cloud_cover;
  document.getElementById("scene-readout").textContent = `${year}: median of ${record.scene_ids.length} selected scenes; scene cloud cover ${Math.min(...clouds).toFixed(2)}–${Math.max(...clouds).toFixed(2)}%. Acquisition dates: ${[...record.dates].sort().join(", ")}.`;
}

function applyHeat() {
  const year = Number(yearInput.value);
  yearLabel.textContent = year;
  updatePills();
  describeSpatial(year);
  updateCampusSummary();
  updateCampusResearch();
  updateSceneReadout(year);
  updateMeasuredDistance();
  if (!map.getSource("heat-field") || !heatBounds || !heatBounds[String(year)]) return;
  showHeat("field", year);
  Object.entries(ZONE_PARTS).forEach(([part, inputId]) => {
    const on = document.getElementById(inputId).checked;
    map.setLayoutProperty(`heat-${part}`, "visibility", on ? "visible" : "none");
    if (on) showHeat(part, year);
  });
  const clustersOn = document.getElementById("show-cluster").checked;
  if (map.getLayer("heat-cluster")) {
    map.setLayoutProperty("heat-cluster", "visibility", clustersOn ? "visible" : "none");
    if (clustersOn) showHeat("cluster", year);
  }
}

const VANTAGE = [-119.8136, 47.2521];

function jumpTo(year) {
  yearInput.value = String(year);
  applyHeat();
  map.flyTo({ center: VANTAGE, zoom: 13.4, essential: true });
}

yearInput.addEventListener("input", applyHeat);

function setZone(id, visible) {
  if (!map.getLayer(id)) return;
  map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
}
document.getElementById("show-a").addEventListener("change", (event) => {
  setZone("zone-a", event.target.checked);
  applyHeat();
});
document.getElementById("show-b").addEventListener("change", (event) => {
  setZone("zone-b", event.target.checked);
  applyHeat();
});
document.getElementById("show-c").addEventListener("change", (event) => {
  setZone("zone-c", event.target.checked);
  applyHeat();
});
document.getElementById("show-cluster").addEventListener("change", applyHeat);
document.getElementById("jump-2008").addEventListener("click", () => jumpTo(2008));
document.getElementById("jump-2026").addEventListener("click", () => jumpTo(2026));

document.getElementById("close").addEventListener("click", closeDrawer);

function setCharts(open) {
  document.getElementById("pud").classList.toggle("open", open);
  if (open) {
    closeDrawer();
    controls.classList.remove("open");
    if (groupedChart) groupedChart.resize();
  }
  document.getElementById("charts-toggle").hidden = open;
  syncPanelAccess();
}
document.getElementById("charts-toggle").addEventListener("click", () => setCharts(true));
document.getElementById("close-charts").addEventListener("click", () => setCharts(false));

function syncPanelAccess() {
  controls.inert = mobileLayout.matches && !controls.classList.contains("open");
  drawer.inert = !drawer.classList.contains("open");
  document.getElementById("pud").inert = !document.getElementById("pud").classList.contains("open");
  controlsToggle.setAttribute("aria-expanded", String(controls.classList.contains("open")));
}

function setControls(open) {
  if (open) {
    closeDrawer();
    setCharts(false);
  }
  controls.classList.toggle("open", open);
  syncPanelAccess();
}

controlsToggle.addEventListener("click", () => setControls(!controls.classList.contains("open")));
document.getElementById("close-controls").addEventListener("click", () => {
  setControls(false);
  controlsToggle.focus();
});
campusSelect.addEventListener("change", () => {
  const feature = campusesCache?.features.find((item) => item.properties.id === campusSelect.value);
  if (feature) {
    openCampus(feature);
    if (mobileLayout.matches) document.getElementById("close").focus({ preventScroll: true });
  }
});
mobileLayout.addEventListener("change", () => {
  syncPanelAccess();
  map.resize();
});
syncPanelAccess();
