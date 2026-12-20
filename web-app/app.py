"""
US Accident Severity Prediction - Backend (Flask)

Uses the model we trained in us_accident_severity_prediction.ipynb:
    text = Street + City + State + Weather_Condition
    TfidfVectorizer(max_features=50_000) -> LogisticRegression()

The notebook saves two files; put both in the model/ folder:
    model/logistic_regression_model.pkl
    model/tfidf_vectorizer.pkl

Endpoints:
  GET  /              -> the web page
  GET  /api/health    -> is the model loaded?
  GET  /api/project   -> numbers from our notebook (dataset + results)
  POST /api/predict   -> predicted Severity (1-4) for one accident
  GET  /api/locate    -> where the accident is on the US map (free Photon / OpenStreetMap search, no API key)
  GET  /api/road      -> the real shape of the road there, for the 3D view (free OSRM road service)
  GET  /api/area      -> real 3D buildings + streets around it (free OpenFreeMap / OpenStreetMap data)
"""
import json
import math
from concurrent.futures import ThreadPoolExecutor
import urllib.parse
import urllib.request
from pathlib import Path

import joblib
import numpy as np
from flask import Flask, jsonify, request, send_from_directory
from sklearn.pipeline import Pipeline

import area3d

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "model" / "logistic_regression_model.pkl"
VECTORIZER_PATH = BASE_DIR / "model" / "tfidf_vectorizer.pkl"

# Same columns, same order as in the notebook:
# text_columns = ['Street', 'City', 'State', 'Weather_Condition']
TEXT_COLUMNS = ["Street", "City", "State", "Weather_Condition"]

# Severity as defined in the US Accidents dataset (1 = least, 4 = most severe)
SEVERITY_INFO = {
    1: {"label": "Low", "description": "Least severe accident, short delay to traffic."},
    2: {"label": "Moderate", "description": "Typical accident, some delay to traffic."},
    3: {"label": "High", "description": "Serious accident, long delay to traffic."},
    4: {"label": "Severe", "description": "Most severe accident, very long delay or road closed."},
}

# ---- Numbers from our notebook (us_accident_severity_prediction.ipynb) ----
PROJECT = {
    "rows": 100_000,          # pd.read_csv(..., nrows=100000)
    "columns": 46,
    # Output of: print(labels.value_counts().sort_index())
    # Fill in e.g. {1: 1234, 2: 70000, 3: 25000, 4: 3766} to show the chart.
    "severity_counts": None,
    "dropped_columns": ["ID", "Source", "End_Time", "End_Lat", "End_Lng", "Description",
                        "Country", "Zipcode", "Airport_Code", "Weather_Timestamp", "Timezone"],
    "dropped_mostly_empty": ["Wind_Chill(F)", "Precipitation(in)"],
    # Output of the "checking for missing values" cell, e.g. {"Wind_Chill(F)": 12345, ...}
    "missing_values": None,
    "train_rows": 80_000,
    "test_rows": 20_000,
    "tfidf_max_features": 50_000,
    "text_columns": TEXT_COLUMNS,
    # Test-set results of the four models from the notebook
    "models": [
        {"name": "Logistic Regression", "accuracy": 0.9079, "precision": 0.9065, "recall": 0.9079,
         "macro_f1": 0.4537, "weighted_f1": 0.9071, "in_app": True},
        {"name": "Decision Tree", "accuracy": 0.8910, "precision": 0.8904, "recall": 0.8910,
         "macro_f1": 0.4449, "weighted_f1": 0.8899},
        {"name": "Naive Bayes", "accuracy": 0.8732, "precision": 0.8730, "recall": 0.8732,
         "macro_f1": 0.4366, "weighted_f1": 0.8728},
        {"name": "Neural Network (MLP)", "accuracy": 0.9283, "precision": 0.9270, "recall": 0.9283,
         "macro_f1": 0.4642, "weighted_f1": 0.9277},
    ],
}

app = Flask(__name__, static_folder="frontend", static_url_path="")

print(f"Loading model from {MODEL_PATH} ...")
loaded = joblib.load(MODEL_PATH)
if isinstance(loaded, Pipeline):
    # older version: one file with TF-IDF + model together
    pipeline = loaded
else:
    # final notebook: the model and the TF-IDF vectorizer are saved as two files
    print(f"Loading vectorizer from {VECTORIZER_PATH} ...")
    pipeline = Pipeline([("tfidf", joblib.load(VECTORIZER_PATH)), ("model", loaded)])
tfidf = pipeline.named_steps["tfidf"]
clf = pipeline.named_steps["model"]
feature_names = tfidf.get_feature_names_out()
print("Model loaded. Classes:", list(clf.classes_))


def build_text(data: dict) -> str:
    """Same as the notebook: fillna('') -> astype(str) -> ' '.join over the 4 columns."""
    return " ".join(str(data.get(col) or "").strip() for col in TEXT_COLUMNS)


def top_words(text: str, class_index: int, k: int = 6):
    """The input words that pushed the model most toward (or away from) the predicted severity."""
    vec = tfidf.transform([text])
    idx = vec.indices
    if len(idx) == 0:
        return []
    contrib = vec.data * clf.coef_[class_index, idx]
    order = np.argsort(-np.abs(contrib))[:k]
    return [{"word": str(feature_names[idx[i]]), "weight": round(float(contrib[i]), 3)} for i in order]


@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/api/health")
def health():
    return jsonify(status="ok", vocabulary_size=len(feature_names), input_columns=TEXT_COLUMNS)


@app.get("/api/project")
def project():
    return jsonify(PROJECT)


@app.post("/api/predict")
def predict():
    data = request.get_json(silent=True) or {}
    if not any(str(data.get(c) or "").strip() for c in TEXT_COLUMNS):
        return jsonify(error="Please fill in at least one field."), 400

    text = build_text(data)
    probs = pipeline.predict_proba([text])[0]
    best = int(np.argmax(probs))
    severity = int(clf.classes_[best])

    return jsonify(
        input_text=text,
        severity=severity,
        label=SEVERITY_INFO[severity]["label"],
        description=SEVERITY_INFO[severity]["description"],
        confidence=round(float(probs[best]), 4),
        probabilities={str(int(c)): round(float(p), 4) for c, p in zip(clf.classes_, probs)},
        known_words=int(tfidf.transform([text]).nnz),
        top_words=top_words(text, best),
    )


# ---- Map: find the accident location (free, no API key) ----
# Photon (photon.komoot.io) searches OpenStreetMap data. Only US results are accepted.
GEOCODER_URL = "https://photon.komoot.io/api/"
US_STATES = {  # abbreviation -> (name, center lat, center lng)
    "AL": ("Alabama", 32.8, -86.8), "AK": ("Alaska", 64.7, -152.0), "AZ": ("Arizona", 34.3, -111.7),
    "AR": ("Arkansas", 34.9, -92.4), "CA": ("California", 37.2, -119.5), "CO": ("Colorado", 39.0, -105.5),
    "CT": ("Connecticut", 41.6, -72.7), "DE": ("Delaware", 39.0, -75.5), "DC": ("District of Columbia", 38.9, -77.0),
    "FL": ("Florida", 28.6, -82.4), "GA": ("Georgia", 32.7, -83.4), "HI": ("Hawaii", 20.8, -156.3),
    "ID": ("Idaho", 44.4, -114.6), "IL": ("Illinois", 40.0, -89.2), "IN": ("Indiana", 39.9, -86.3),
    "IA": ("Iowa", 42.1, -93.5), "KS": ("Kansas", 38.5, -98.4), "KY": ("Kentucky", 37.5, -85.3),
    "LA": ("Louisiana", 31.1, -92.0), "ME": ("Maine", 45.4, -69.2), "MD": ("Maryland", 39.0, -76.8),
    "MA": ("Massachusetts", 42.3, -71.8), "MI": ("Michigan", 44.3, -85.4), "MN": ("Minnesota", 46.3, -94.3),
    "MS": ("Mississippi", 32.7, -89.7), "MO": ("Missouri", 38.4, -92.5), "MT": ("Montana", 47.0, -109.6),
    "NE": ("Nebraska", 41.5, -99.8), "NV": ("Nevada", 39.3, -116.6), "NH": ("New Hampshire", 43.7, -71.6),
    "NJ": ("New Jersey", 40.2, -74.7), "NM": ("New Mexico", 34.4, -106.1), "NY": ("New York", 42.9, -75.5),
    "NC": ("North Carolina", 35.6, -79.4), "ND": ("North Dakota", 47.5, -100.5), "OH": ("Ohio", 40.3, -82.8),
    "OK": ("Oklahoma", 35.6, -97.5), "OR": ("Oregon", 43.9, -120.6), "PA": ("Pennsylvania", 40.9, -77.8),
    "RI": ("Rhode Island", 41.7, -71.5), "SC": ("South Carolina", 33.9, -80.9), "SD": ("South Dakota", 44.4, -100.2),
    "TN": ("Tennessee", 35.9, -86.4), "TX": ("Texas", 31.5, -99.3), "UT": ("Utah", 39.3, -111.7),
    "VT": ("Vermont", 44.1, -72.7), "VA": ("Virginia", 37.5, -78.9), "WA": ("Washington", 47.4, -120.5),
    "WV": ("West Virginia", 38.6, -80.6), "WI": ("Wisconsin", 44.6, -89.9), "WY": ("Wyoming", 43.0, -107.5),
}


def _search(query: str, state_name: str | None, places_only: bool, city: str = ""):
    """One Photon search. Returns (lat, lng, label) of the first US hit in the right state, or None."""
    params = [("q", query), ("limit", "15"), ("lang", "en")]
    if not places_only:
        params += [("osm_tag", "highway")]          # streets and roads only
    else:
        params += [("osm_tag", "place:city"), ("osm_tag", "place:town"), ("osm_tag", "place:village"),
                   ("osm_tag", "place:hamlet"), ("osm_tag", "place:suburb")]
    features = _fetch_json(GEOCODER_URL + "?" + urllib.parse.urlencode(params)).get("features", [])
    for f in features:
        pr = f["properties"]
        if pr.get("countrycode") != "US":
            continue
        if state_name and pr.get("state") != state_name:
            continue
        if city:  # the result must be in (or be) the city we typed
            names = {str(pr.get(k, "")).lower() for k in ("name", "city", "county", "district", "locality")}
            if not any(city.lower() == n or city.lower() in n for n in names if n):
                continue
        lng, lat = f["geometry"]["coordinates"]
        parts = [pr.get("name"), pr.get("city"), pr.get("state")]
        label = ", ".join(dict.fromkeys(p for p in parts if p))
        return lat, lng, label
    return None


_located: dict = {}   # remembers places we already found, so each is only searched once


def locate(street: str, city: str, state: str) -> dict:
    key = (street.lower(), city.lower(), state.upper())
    if key in _located:
        return _located[key]
    state_info = US_STATES.get(state.upper())
    state_name = state_info[0] if state_info else None
    tries = []
    if street and city:
        tries.append((f"{street}, {city}, {state_name or ''}", "street", False))
    if city:
        tries.append((f"{city}, {state_name or ''}", "city", True))
    failed = False
    for query, level, places_only in tries:
        try:
            hit = _search(query.strip(", "), state_name, places_only, city)
        except Exception as e:  # no internet, service slow or down...
            print("Map search failed:", e)
            failed = True
            continue
        if hit:
            lat, lng, label = hit
            _located[key] = {"found": True, "level": level, "lat": lat, "lng": lng, "label": label}
            return _located[key]
    if not failed:
        _located[key] = _fallback(state_info)
    return _fallback(state_info)


def _fallback(state_info) -> dict:
    if state_info:  # fall back to the middle of the state
        return {"found": True, "level": "state", "lat": state_info[1], "lng": state_info[2], "label": state_info[0]}
    return {"found": False, "level": "usa", "lat": 39.5, "lng": -98.35, "label": "United States"}


@app.get("/api/locate")
def api_locate():
    a = request.args
    return jsonify(locate((a.get("street") or "").strip(), (a.get("city") or "").strip(), (a.get("state") or "").strip()))


# ---- 3D view: the real shape of the road at the accident (free OSRM service, no API key) ----
# 1) snap the accident point to the nearest road
# 2) snap 8 points around it (350 m away) and keep the two on the same road, on opposite sides
# 3) ask OSRM for the driving route between them through the accident point -> the road's shape
OSRM_URL = "https://router.project-osrm.org"
ROAD_REACH = 350      # metres to look around the accident
ROAD_KEEP = 300       # metres of road to keep on each side
_roads: dict = {}


def _fetch_json(url: str, tries: int = 2) -> dict:
    """Download JSON from a free service; try again once if it is slow or busy."""
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "accident-severity-student-project/1.0"})
            with urllib.request.urlopen(req, timeout=6) as r:
                return json.load(r)
        except Exception:
            if attempt == tries - 1:
                raise


def _osrm(path: str) -> dict:
    return _fetch_json(OSRM_URL + path)


def _nearest(lat: float, lng: float):
    w = _osrm(f"/nearest/v1/driving/{lng:.6f},{lat:.6f}?number=1")["waypoints"][0]
    return w["location"][1], w["location"][0], w.get("name", "")


def road_shape(lat: float, lng: float) -> dict:
    key = (round(lat, 5), round(lng, 5))
    if key in _roads:
        return _roads[key]
    plat, plng, name = _nearest(lat, lng)
    m_lat = 111_320.0
    m_lng = 111_320.0 * math.cos(math.radians(plat))

    def to_m(la, ln):  # metres east / north of the accident
        return ((ln - plng) * m_lng, (la - plat) * m_lat)

    around = []
    for k in range(8):
        a = k * math.pi / 4
        around.append((plat + ROAD_REACH * math.cos(a) / m_lat, plng + ROAD_REACH * math.sin(a) / m_lng))
    with ThreadPoolExecutor(8) as pool:
        cands = list(pool.map(lambda p: _nearest(*p), around))
    same = [c for c in cands if c[2] == name]
    if len(same) < 2:
        same = cands
    # the two snapped points on the most opposite sides of the accident
    best, pair = -2.0, None
    for i in range(len(same)):
        for j in range(i + 1, len(same)):
            ax, ay = to_m(same[i][0], same[i][1])
            bx, by = to_m(same[j][0], same[j][1])
            la, lb = math.hypot(ax, ay), math.hypot(bx, by)
            if la < 20 or lb < 20:
                continue
            opposite = -(ax * bx + ay * by) / (la * lb)   # 1 = exactly opposite
            if opposite > best:
                best, pair = opposite, (same[i], same[j])
    if not pair:
        raise ValueError("no road around this point")
    A, B = pair
    route = _osrm(f"/route/v1/driving/{A[1]:.6f},{A[0]:.6f};{plng:.6f},{plat:.6f};{B[1]:.6f},{B[0]:.6f}"
                  "?overview=full&geometries=geojson")["routes"][0]
    pts = []
    for ln, la in route["geometry"]["coordinates"]:
        x, y = to_m(la, ln)
        if not pts or math.hypot(x - pts[-1][0], y - pts[-1][1]) > 0.5:
            pts.append((x, y))
    # keep only the piece of road around the accident: stop when it gets too far or turns back
    c = min(range(len(pts)), key=lambda i: math.hypot(*pts[i]))

    def walk(step):
        out, i = [], c
        while 0 <= i + step < len(pts):
            nxt, cur = pts[i + step], pts[i]
            if math.hypot(*nxt) > ROAD_KEEP:
                break
            if out or i != c:
                prev = pts[i - step]
                v1 = (cur[0] - prev[0], cur[1] - prev[1])
                v2 = (nxt[0] - cur[0], nxt[1] - cur[1])
                n = math.hypot(*v1) * math.hypot(*v2)
                if n and (v1[0] * v2[0] + v1[1] * v2[1]) / n < -0.2:   # sharp turn back (U-turn)
                    break
            out.append(nxt)
            i += step
        return out

    shape = list(reversed(walk(-1))) + [pts[c]] + walk(1)
    if len(shape) < 2:
        raise ValueError("road too short")
    result = {"name": name or "unnamed road", "lat": plat, "lng": plng,   # points are metres east/north of lat/lng
              "points": [[round(x, 1), round(y, 1)] for x, y in shape]}
    _roads[key] = result
    return result


def road_from_map_data(lat: float, lng: float) -> dict:
    """Backup when OSRM is down: take the nearest street from the OpenStreetMap
    map data (the same data used for the 3D buildings and streets)."""
    roads = area3d.area(lat, lng)["roads"]
    rank = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 1, "tertiary": 2, "minor": 3, "service": 5}
    best = None
    for r in roads:
        pts = r["pts"]
        for i in range(len(pts) - 1):
            (ax, ay), (bx, by) = pts[i], pts[i + 1]
            dx, dy = bx - ax, by - ay
            t = max(0.0, min(1.0, -(ax * dx + ay * dy) / ((dx * dx + dy * dy) or 1)))
            cx, cy = ax + t * dx, ay + t * dy
            score = math.hypot(cx, cy) + 15 * rank.get(r["cls"], 4)   # close, and prefer bigger streets
            if not best or score < best[0]:
                best = (score, cx, cy, r)
    if not best:
        raise ValueError("no street nearby")
    _, cx, cy, r = best
    m_lat, m_lng = 111_320.0, 111_320.0 * math.cos(math.radians(lat))
    return {"name": r["cls"] + " road", "lat": lat + cy / m_lat, "lng": lng + cx / m_lng,
            "points": [[round(x - cx, 1), round(y - cy, 1)] for x, y in r["pts"]]}


@app.get("/api/road")
def api_road():
    lat, lng = float(request.args["lat"]), float(request.args["lng"])
    try:
        return jsonify(found=True, **road_shape(lat, lng))
    except Exception as e:  # OSRM busy / no internet
        print("Road shape (OSRM) failed:", e, "- using OpenStreetMap map data instead")
    try:
        return jsonify(found=True, **road_from_map_data(lat, lng))
    except Exception as e:
        print("Road shape failed:", e)
        return jsonify(found=False)



@app.get("/api/area")
def api_area():
    try:
        return jsonify(found=True, **area3d.area(float(request.args["lat"]), float(request.args["lng"])))
    except Exception as e:  # no internet...
        print("Buildings failed:", e)
        return jsonify(found=False, buildings=[], roads=[])


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8000, debug=False)
