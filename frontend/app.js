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
const drawer = document.getElementById("drawer");
const controls = document.getElementById("controls");
const controlsToggle = document.getElementById("controls-toggle");
const campusSelect = document.getElementById("campus-select");
const mobileLayout = window.matchMedia("(max-width: 900px)");
const acresInput = document.getElementById("acres");
const mwInput = document.getElementById("mw");
const forecastPanel = document.getElementById("forecast-panel");

let metrics = null;
let heatBounds = null;
let spatial = null;
const heatYear = {};
let selectedId = null;
let historyChart = null;
let decayChart = null;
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
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        attribution: "Imagery &copy; Esri",
      },
    },
    layers: [{ id: "satellite", type: "raster", source: "satellite" }],
  },
  center: [-119.838, 47.243],
  zoom: 12.6,
});

map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

function draftCurve(acreage, mw) {
  const peak = 5 + (acreage - 70) * 0.035 + (mw - 100) * 0.008;
  const scale = 400 + acreage * 6;
  const distances = [0, 100, 250, 500, 750, 1000, 1500, 2000, 3000, 5000];
  const temps = distances.map((distance) => Math.max(0, peak * Math.exp(-distance / scale)));
  const radius = Math.min(5000, Math.max(250, scale * Math.log(Math.max(peak, 0.5) / 0.5)));
  return { distances, temps, radius, peak };
}

function ring(lon, lat, radiusM) {
  const coords = [];
  const latScale = 111320;
  const lonScale = 111320 * Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i <= 64; i += 1) {
    const angle = (i / 64) * Math.PI * 2;
    coords.push([
      lon + (radiusM * Math.cos(angle)) / lonScale,
      lat + (radiusM * Math.sin(angle)) / latScale,
    ]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } };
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
        min: 28,
        max: 54,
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
      y: { min: -2, max: 16, ticks: { color: "#fff" }, grid: { color: "rgba(255,255,255,0.06)" }, title: { display: true, text: "°C above crops", color: "#fff" } },
    },
  };
}

function showForecast() {
  const acreage = Number(acresInput.value);
  const mw = Number(mwInput.value);
  document.getElementById("acre-label").textContent = `${acreage} acres`;
  document.getElementById("mw-label").textContent = `${mw} MW`;
  const curve = draftCurve(acreage, mw);
  forecastPanel.classList.add("open");
  if (decayChart) decayChart.resize();
  document.getElementById("forecast-summary").textContent =
    `About ${curve.peak.toFixed(1)}°C above cropland at the building edge, down to 0.5°C at ${(curve.radius / 1000).toFixed(1)} km.*`;
  if (decayChart) {
    decayChart.data.labels = curve.distances.map((distance) => distance >= 1000 ? `${distance / 1000} km` : `${distance} m`);
    decayChart.data.datasets[0].data = curve.temps;
    decayChart.update();
  }
  if (!selectedId || !campusesCache || !map.getSource("plume")) return;
  const feature = campusesCache.features.find((item) => item.properties.id === selectedId);
  const [lon, lat] = centroid(feature);
  map.getSource("plume").setData({ type: "FeatureCollection", features: [ring(lon, lat, curve.radius)] });
}

function openCampus(feature) {
  const props = feature.properties;
  selectedId = props.id;
  campusSelect.value = props.id;
  controls.classList.remove("open");
  const record = metrics.facilities[props.id];
  const aboveCrop = gapSeries(props.id);
  const rangeAbove = subtract(record.series.C1_rangeland, record.series.C2_cropland);
  const last = aboveCrop.length - 1;
  const early = average(aboveCrop.slice(0, 3));
  const late = average(aboveCrop.slice(-3));

  document.getElementById("early-gap").textContent = `${early.toFixed(1)}°C`;
  document.getElementById("late-gap").textContent = `${late.toFixed(1)}°C`;
  document.getElementById("change-gap").textContent = `+${(late - early).toFixed(1)}°C`;
  document.getElementById("campus-name").textContent = record.name;
  document.getElementById("campus-meta").textContent = `${record.operator} · Quincy, WA`;
  document.getElementById("stat-acres").textContent = `${record.acreage} acres`;
  document.getElementById("stat-mw").textContent = `${record.estimated_mw} MW`;
  document.getElementById("stat-zone").textContent =
    `Zone A in ${metrics.years[last]}: ${aboveCrop[last].toFixed(1)}°C above irrigated cropland.`;
  document.getElementById("stat-crop").textContent =
    `Versus cropland that year: ${aboveCrop[last].toFixed(1)}°C hotter`;
  document.getElementById("stat-range").textContent =
    `Versus dry rangeland: ${(record.series.A_core[last] - record.series.C1_rangeland[last]).toFixed(1)}°C`;

  historyChart.data.labels = metrics.years;
  historyChart.data.datasets[0].data = aboveCrop;
  historyChart.data.datasets[1].data = metrics.years.map(() => 0);
  historyChart.data.datasets[2].data = rangeAbove;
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
  if (forecastPanel.classList.contains("open")) showForecast();
}

function closeDrawer() {
  drawer.classList.remove("open");
  document.getElementById("charts-toggle").hidden = false;
  if (selectedId && markers[selectedId]) markers[selectedId].classList.remove("selected");
  if (selectedId) map.setFeatureState({ source: "campuses", id: selectedId }, { selected: false });
  selectedId = null;
  campusSelect.value = "";
  if (map.getSource("plume")) {
    map.getSource("plume").setData({ type: "FeatureCollection", features: [] });
  }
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
          label: "Irrigated cropland, 3–5 km",
          data: BAR_YEARS.map((year) => yearValue(null, "C2_cropland", year)),
          backgroundColor: "#1B9E77",
        },
        {
          label: "Dry rangeland, 3–5 km",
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
        { label: "Its irrigated cropland, 3–5 km", data: [], backgroundColor: "#1B9E77" },
        { label: "Its dry rangeland, 3–5 km", data: [], backgroundColor: "#8C6D46" },
      ],
    },
    options: barOptions(),
  });
  historyChart = new Chart(document.getElementById("history"), {
    type: "line",
    data: {
      labels: [],
      datasets: [
        { label: "Campus core", data: [], borderColor: "#fb923c", backgroundColor: "rgba(251,146,60,0.15)", fill: true, pointRadius: 2, borderWidth: 3, tension: 0.25 },
        { label: "Irrigated cropland", data: [], borderColor: "#38bdf8", pointRadius: 0, tension: 0.2 },
        { label: "Dry rangeland", data: [], borderColor: "#94a3b8", pointRadius: 0, tension: 0.2 },
      ],
    },
    options: theme,
  });
  decayChart = new Chart(document.getElementById("decay"), {
    type: "line",
    data: {
      labels: [],
      datasets: [{ label: "°C above cropland", data: [], borderColor: "#fb923c", pointRadius: 2, tension: 0.25 }],
    },
    options: { ...theme, plugins: { legend: { display: false } } },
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

map.on("load", async () => {
  const [facilityData, zoneData, metricData, hotspotData] = await Promise.all([
    fetch(asset("data/geojson/facilities_quincy.geojson")).then((response) => response.json()),
    fetch(asset("data/geojson/zones_quincy.geojson")).then((response) => response.json()),
    fetch("metrics.json?v=2008").then((response) => response.json()),
    fetch("spatial.json?v=class").then((response) => response.json()),
  ]);
  metrics = metricData;
  spatial = hotspotData;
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

  heatBounds = await fetch("overlay_bounds.json?v=2008").then((response) => response.json());
  const startYear = Number(yearInput.value);
  addHeatLayer("field", startYear, "visible");
  ["a", "b", "c"].forEach((part) => addHeatLayer(part, startYear, "none"));
  addHeatLayer("cluster", startYear, document.getElementById("show-cluster").checked ? "visible" : "none");
  describeSpatial(startYear);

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
      "fill-color": ["case", ["boolean", ["feature-state", "selected"], false], "#fb923c", "#ffffff"],
      "fill-opacity": 0.02,
    },
  });
  map.addLayer({
    id: "campuses-line",
    type: "line",
    source: "campuses",
    paint: {
      "line-color": ["case", ["boolean", ["feature-state", "selected"], false], "#fb923c", "#ffffff"],
      "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 2, 1],
      "line-opacity": 0.55,
    },
  });
  map.addSource("plume", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: "plume",
    type: "line",
    source: "plume",
    paint: { "line-color": "#fb923c", "line-width": 2, "line-dasharray": [2, 1] },
  });

  addMarkers(facilityData);
  updatePills();
  map.on("click", "campuses-fill", (event) => openCampus(event.features[0]));
  map.on("mouseenter", "campuses-fill", () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", "campuses-fill", () => { map.getCanvas().style.cursor = ""; });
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
    button.querySelector(".pill-gap").textContent = `${gap.toFixed(1)}°C above fields`;
  });
}

function fillRise() {
  const list = document.getElementById("rise-list");
  list.innerHTML = "";
  Object.entries(metrics.facilities).forEach(([id, record]) => {
    const gaps = gapSeries(id);
    const early = average(gaps.slice(0, 3));
    const late = average(gaps.slice(-3));
    const row = document.createElement("div");
    row.className = "rise-row";
    row.innerHTML = `<span>${SHORT_NAME[id]}</span><span class="now">${late.toFixed(1)}°C</span><span class="delta">+${(late - early).toFixed(1)}°C</span>`;
    list.appendChild(row);
  });
  const caption = document.getElementById("spark-caption");
  if (caption) {
    const all = metrics.years.map((_, index) => average(Object.keys(metrics.facilities).map((id) => gapSeries(id)[index])));
    const earlyLabel = `${metrics.years[0]}–${String(metrics.years[2]).slice(2)}`;
    const lateLabel = `${metrics.years.at(-3)}–${String(metrics.years.at(-1)).slice(2)}`;
    caption.textContent = `${earlyLabel}: ${average(all.slice(0, 3)).toFixed(1)}°C above fields → ${lateLabel}: ${average(all.slice(-3)).toFixed(1)}°C above fields`;
  }
}

const ZONE_PARTS = { a: "show-a", b: "show-b", c: "show-c" };

function heatUrl(year, part) {
  const suffix = part === "field" ? "field" : part;
  return asset(`data/overlays/clipped/quincy_${year}_${suffix}.png?v=class`);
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
  const probability = row.p_value <= 0.01 ? "p < 0.01" : `p = ${row.p_value.toFixed(2)}`;
  readout.textContent =
    `${year}: Moran’s I is ${row.morans_i.toFixed(2)} on ${row.block_m} m blocks of the valley floor (${probability}, 199 rearrangements). ` +
    `Irrigated fields that summer averaged ${row.baseline_c}°C. ` +
    `${row.hot_cluster_pct}% of the valley is a hot cluster: more than 12°C above the fields, with neighbors that hot. ` +
    `${row.cool_cluster_pct}% is a cool cluster: at least 2°C cooler than the fields, with neighbors that cool.`;
}

function applyHeat() {
  const year = Number(yearInput.value);
  yearLabel.textContent = year;
  updatePills();
  describeSpatial(year);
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

acresInput.addEventListener("input", showForecast);
mwInput.addEventListener("input", showForecast);
document.getElementById("forecast-acres").addEventListener("click", showForecast);
document.getElementById("forecast-mw").addEventListener("click", showForecast);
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
