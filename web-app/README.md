# US Accident Severity Predictor

Web app (Flask backend + HTML/CSS/JS frontend) for our AI course model trained on the
Kaggle **US Accidents (2016–2023)** dataset.

**Model:** `Pipeline(TfidfVectorizer(max_features=30000) -> LogisticRegression(saga))`
**Input:** `Street + City + State + Weather_Condition` joined into one text
**Output:** accident Severity 1–4 (1 = least traffic impact, 4 = most)

## Project structure
```
web-app/
├── app.py                 # Flask backend (loads model, /api/predict)
├── area3d.py              # real buildings + streets for the 3D view
├── model/logistic_regression_model.pkl
├── frontend/
│   ├── index.html, style.css, app.js   # the web page
│   ├── crash3d.js                      # small 3D view of the predicted accident
│   └── vendor/                         # Three.js + Leaflet (map) libraries
└── requirements.txt
```

## Run it (easy way)
- **Mac:** double-click `Start App.command`. A Terminal window opens and the website opens in your browser by itself.
- **Windows:** double-click `Start App (Windows).bat`.
- To stop the app, close that Terminal window.
- The first run on a new computer installs the libraries automatically (about 1 minute).

## Run it (manual way)
```bash
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py
```
Open http://127.0.0.1:8000

> scikit-learn must be **1.9.1** (the version the model was saved with).

## API
`POST /api/predict`
```json
{"Street": "I-95 N", "City": "Miami", "State": "FL", "Weather_Condition": "Heavy Rain"}
```
Response: `severity`, `label`, `confidence`, `probabilities` (per class), `top_words`
(the words that most influenced the prediction, from coefficient × TF-IDF weight).

`GET /api/health` – model status.

`GET /api/locate?street=..&city=..&state=..` – finds the place for the map with the free
Photon search (OpenStreetMap data, US results only). If the street or city isn't found it
shows the middle of the state. Map tiles: Esri World Street Map. Both are free with no API key,
but they need an internet connection.

`GET /api/road?lat=..&lng=..` – the real shape of the road at that point (about 600 m of it), from the
free OSRM road service (OpenStreetMap data). The 3D view builds its road along this shape;
without internet it uses a straight road.

`GET /api/area?lat=..&lng=..` – real buildings (footprint + height) and streets around that point,
read from free OpenFreeMap vector tiles (OpenStreetMap data, no API key). Code: `area3d.py`.


## The page
1. **Enter an accident** (Street, City, State, Weather_Condition, the same 4 columns as the notebook).
2. **Prediction**: the severity, the probability of each class, and the words that influenced it.
3. **Simulator**: a real US map showing where the accident is (marker colored by severity), next to a small 3D picture of an accident of that severity, in that weather. The 3D road takes the real shape of that street (curves, corners), and the ground is the real
satellite photo of that place (free Esri World Imagery, no API key), and on top of it the real
streets and real 3D buildings (OpenStreetMap footprints + heights) within ~450 m. Change the
location and the whole 3D place changes. Sidewalks, curbs, lane lines and street lamps are 3D, and 3D trees are planted wherever the
satellite photo shows tree tops (in the photo's real colour). Buildings and trees between the
camera and the crash are cut away.
4. **How we built the model**: the steps from `us_accident_severity_prediction.ipynb` (load, clean, split, TF-IDF, 4 models, save).

To show the other models' accuracy, put the numbers in `PROJECT["models"]` in `app.py`.
