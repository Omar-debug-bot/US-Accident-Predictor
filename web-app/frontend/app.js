import { CrashView, weatherKind } from './crash3d.js';

const STATES = ["AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"];
const WEATHER = ["Fair","Clear","Cloudy","Mostly Cloudy","Partly Cloudy","Overcast","Light Rain","Rain","Heavy Rain","Light Snow","Snow","Fog","Haze","Thunderstorm"];
const COLORS = { 1: "var(--s1)", 2: "var(--s2)", 3: "var(--s3)", 4: "var(--s4)" };
const NAMES = { 1: "Low", 2: "Moderate", 3: "High", 4: "Severe" };
const WEATHER_NAMES = { clear: "clear weather", cloudy: "cloudy weather", rain: "rain", snow: "snow", fog: "fog" };

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString("en-US");
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const form = $("form");

STATES.forEach((s) => $("state").add(new Option(s, s)));
WEATHER.forEach((w) => $("weather").append(new Option(w)));

const view = new CrashView($("crash"));

// ---- Real US map: free Esri street map tiles + OpenStreetMap place search, no API key ----
const SEV_HEX = { 1: "#2e9e5b", 2: "#d6a100", 3: "#e3702a", 4: "#d1323a" };
const map = L.map("map", { zoomControl: true, scrollWheelZoom: false }).setView([39.5, -98.35], 4);
L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
  maxZoom: 19,
  attribution: "Tiles &copy; Esri · places from OpenStreetMap (Photon)",
}).addTo(map);
let marker = null;
const ZOOM = { street: 14, city: 11, state: 6, usa: 4 };

// make the 3D road the same shape as the real street (only when the street or city was found)
let roadRequest = 0;
async function loadRoad(loc, d, input) {
  const id = ++roadRequest;
  const weather = WEATHER_NAMES[weatherKind(input.Weather_Condition)];
  if (loc.level !== "street" && loc.level !== "city") {
    view.setRoad(null);
    $("caption").textContent = `Severity ${d.severity} accident in ${weather} · straight road (place not found)`;
    return;
  }
  $("caption").textContent = "Loading the real road shape…";
  const road = await (await fetch(`/api/road?lat=${loc.lat}&lng=${loc.lng}`)).json();
  if (id !== roadRequest) return;   // a newer prediction started meanwhile
  if (!road.found) {
    view.setRoad(null);
    $("caption").textContent = `Severity ${d.severity} accident in ${weather} · straight road (road shape not available)`;
    return;
  }
  $("caption").textContent = `Loading the real buildings around ${road.name}…`;
  const buildings = await view.setRoad(road);
  if (id !== roadRequest) return;
  $("caption").textContent = `Severity ${d.severity} accident in ${weather} · ${road.name} in 3D · ${buildings} real buildings`;
}

async function showOnMap(input, d) {
  $("mapLabel").textContent = "Finding the place on the map…";
  try {
    const q = new URLSearchParams({ street: input.Street, city: input.City, state: input.State });
    const loc = await (await fetch(`/api/locate?${q}`)).json();
    if (marker) marker.remove();
    marker = L.circleMarker([loc.lat, loc.lng], {
      radius: 11, color: "#fff", weight: 3, fillColor: SEV_HEX[d.severity], fillOpacity: 1,
    }).addTo(map).bindPopup(`<b>Severity ${d.severity} — ${d.label}</b><br>${esc(loc.label)}`);
    map.flyTo([loc.lat, loc.lng], ZOOM[loc.level], { duration: 1.2 });
    const how = { street: "street found", city: "city found", state: "street/city not found, showing the state", usa: "place not found" }[loc.level];
    $("mapLabel").textContent = `📍 ${loc.label} (${how})`;
    await loadRoad(loc, d, input);
  } catch {
    $("mapLabel").textContent = "Map needs an internet connection.";
  }
}

/* ---------- backend status + notebook numbers ---------- */
fetch("/api/health")
  .then((r) => r.json())
  .then(() => { $("api").classList.add("ok"); $("apiText").textContent = "Model loaded"; })
  .catch(() => { $("api").classList.add("bad"); $("apiText").textContent = "Backend offline — run python app.py"; });

fetch("/api/project").then((r) => r.json()).then(renderNotebook).catch(() => {});

/* ---------- predict ---------- */
document.querySelectorAll("[data-ex]").forEach((b) =>
  b.addEventListener("click", () => {
    for (const [k, v] of Object.entries(JSON.parse(b.dataset.ex))) form.elements[k].value = v;
    form.requestSubmit();
  })
);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(form));
  $("error").hidden = true;
  $("btn").disabled = true;
  $("btn").textContent = "Predicting…";
  try {
    const res = await fetch("/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Prediction failed");
    showPrediction(d, body);
  } catch (err) {
    $("error").textContent = err.message === "Failed to fetch" ? "Cannot reach the backend. Is app.py running?" : err.message;
    $("error").hidden = false;
  } finally {
    $("btn").disabled = false;
    $("btn").textContent = "Predict severity";
  }
});

function showPrediction(d, input) {
  $("empty").hidden = true;
  $("out").hidden = false;
  $("badge").textContent = d.severity;
  $("badge").style.background = COLORS[d.severity];
  $("sevTitle").textContent = `Severity ${d.severity} — ${d.label}`;
  $("sevDesc").textContent = `${d.description} Confidence: ${pct(d.confidence)}.`;

  $("bars").innerHTML = Object.entries(d.probabilities).map(([k, p]) => `
    <div class="bar">
      <span>${k} · ${NAMES[k]}</span>
      <div class="track"><div class="fill" style="width:0;background:${COLORS[k]}" data-w="${p * 100}"></div></div>
      <span class="pct">${pct(p)}</span>
    </div>`).join("");
  requestAnimationFrame(() => document.querySelectorAll(".fill").forEach((f) => (f.style.width = f.dataset.w + "%")));

  $("words").innerHTML = d.top_words.length
    ? d.top_words.map((w) => `<span class="chip ${w.weight > 0 ? "up" : "down"}" title="weight ${w.weight}">${w.weight > 0 ? "▲" : "▼"} ${esc(w.word)}</span>`).join("")
    : `<span class="muted">None of these words are in the model's vocabulary.</span>`;
  $("inputText").textContent = d.input_text;

  view.show({ severity: d.severity, weather: input.Weather_Condition });
  showOnMap(input, d);
  $("caption").textContent = `Severity ${d.severity} accident in ${WEATHER_NAMES[weatherKind(input.Weather_Condition)]} · drag to rotate`;
}

/* ---------- "How we built the model" section ---------- */
function hbars(el, rows, total) {
  const max = Math.max(...rows.map((r) => r.value));
  el.innerHTML = rows.map((r) => `
    <div class="hb">
      <span>${r.label}</span>
      <div class="t"><div style="width:${(r.value / max) * 100}%;background:${r.color}"></div></div>
      <span class="v">${fmt(r.value)} (${pct(r.value / total)})</span>
    </div>`).join("");
}

function renderNotebook(p) {
  $("rows").textContent = fmt(p.rows);
  $("cols").textContent = p.columns;
  // severity chart only when the counts are filled in (PROJECT["severity_counts"] in app.py)
  if (p.severity_counts) {
    hbars($("sevChart"), [1, 2, 3, 4].map((k) => ({ label: `Severity ${k}`, value: p.severity_counts[k], color: COLORS[k] })), p.rows);
  }
  $("dropped").innerHTML = p.dropped_columns.map((c) => `<code>${c}</code>`).join("");
  $("emptyCols").innerHTML = p.dropped_mostly_empty.map((c) => `<code>${c}</code>`).join("");
  if (p.missing_values) {
    hbars($("missChart"), Object.entries(p.missing_values).sort((a, b) => b[1] - a[1])
      .map(([k, v]) => ({ label: k, value: v, color: "#94a3b8" })), p.rows);
  }
  $("train").textContent = fmt(p.train_rows);
  $("test").textContent = fmt(p.test_rows);

  // results table, best model (highest accuracy) highlighted
  const best = p.models.reduce((a, b) => (b.accuracy > a.accuracy ? b : a));
  const inApp = p.models.find((m) => m.in_app);
  const cols = [["accuracy", "Accuracy"], ["precision", "Precision"], ["recall", "Recall"], ["macro_f1", "Macro F1"], ["weighted_f1", "Weighted F1"]];
  $("models").innerHTML =
    `<tr><th>Model</th>${cols.map(([, h]) => `<th style="text-align:right">${h}</th>`).join("")}</tr>` +
    p.models.map((m) => `<tr class="${m === best ? "top" : ""}">
      <td>${m.name}${m === best ? '<span class="tag green">best</span>' : ""}${m.in_app ? '<span class="tag">used in app</span>' : ""}</td>
      ${cols.map(([k]) => `<td class="acc">${m[k].toFixed(4)}</td>`).join("")}
    </tr>`).join("");
  $("bestAcc").textContent = pct(best.accuracy);
  $("bestName").textContent = best.name;
  $("appAcc").textContent = pct(inApp.accuracy);
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
