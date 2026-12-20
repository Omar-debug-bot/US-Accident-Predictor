# Predicting US Accident Severity with Machine Learning

Project documentation. Slides: [Predicting_US_Accident_Severity_with_Machine_Learning.pptx](Predicting_US_Accident_Severity_with_Machine_Learning.pptx)

Course: Introduction to Artificial Intelligence (Semester 4)

## Contents

1. [Overview](#1-overview)
2. [Dataset](#2-dataset)
3. [Data preparation](#3-data-preparation)
4. [Feature engineering (TF-IDF)](#4-feature-engineering-tf-idf)
5. [Models](#5-models)
6. [Results](#6-results)
7. [Web app](#7-web-app)
8. [API reference](#8-api-reference)
9. [How to run](#9-how-to-run)
10. [Limitations and future work](#10-limitations-and-future-work)

---

## 1. Overview

The goal of this project is to predict how **severe** a US traffic accident is, on a scale
of 1 to 4, from where it happened and what the weather was like.

| Severity | Label | Meaning |
|---|---|---|
| 1 | Low | Least severe, short delay to traffic |
| 2 | Moderate | Typical accident, some delay |
| 3 | High | Serious accident, long delay |
| 4 | Severe | Most severe, very long delay or road closed |

The project has two parts:

- **Notebook** (`notebooks/us_accident_severity_prediction.ipynb`): loads and cleans the
  data, turns the text columns into TF-IDF features, trains four classifiers and compares them.
- **Web app** (`web-app/`): a Flask server that loads the trained Logistic Regression model and
  lets you type in an accident to get a prediction, with a map and a 3D view of the place.

## 2. Dataset

- **Source:** [US Accidents (2016–2023)](https://www.kaggle.com/datasets/sobhanmoosavi/us-accidents) on Kaggle,
  file `US_Accidents_March23.csv`.
- **Size used:** the first **100,000 rows** (`pd.read_csv(..., nrows=100000)`), 46 columns.
- **Target:** `Severity` (1–4).
- The CSV is not in the repository because of its size. Put it in `data/` (see `data/README.md`).

## 3. Data preparation

Steps in the notebook, in order:

1. **Drop columns we don't need:** `ID`, `Source`, `End_Time`, `End_Lat`, `End_Lng`,
   `Description`, `Country`, `Zipcode`, `Airport_Code`, `Weather_Timestamp`, `Timezone`.
   These are IDs, end-of-accident details, location duplicates, or free text.
2. **Split features and target:** `features = df.drop('Severity')`, `labels = df['Severity']`.
3. **Inspect:** count numeric vs. categorical columns, the number of accidents per severity
   level, and the missing values per column.
4. **Drop mostly empty columns:** `Wind_Chill(F)` and `Precipitation(in)`.
5. **Fill missing values:**
   - text (categorical) columns → the most common value (`SimpleImputer(strategy='most_frequent')`)
   - numeric columns → the median (`SimpleImputer(strategy='median')`)
6. **Train/test split:** 80% / 20% (`random_state=42`) → 80,000 training rows, 20,000 test rows.

## 4. Feature engineering (TF-IDF)

The model uses four columns, joined into one piece of text per accident:

```
Street + " " + City + " " + State + " " + Weather_Condition
e.g.  "I-95 N Miami FL Heavy Rain"
```

That text is turned into numbers with a **TF-IDF vectorizer** (`TfidfVectorizer`). Each word
gets a weight: high if it appears in this accident's text but is rare across all accidents,
low if it is very common. This lets the model learn that words like a specific interstate, a
city or a weather condition are linked to higher or lower severity.

## 5. Models

Four classifiers were trained on the same TF-IDF features:

| Model | scikit-learn class | Settings |
|---|---|---|
| Logistic Regression | `LogisticRegression` | default |
| Decision Tree | `DecisionTreeClassifier` | `max_depth=25`, `min_samples_leaf=5` |
| Naive Bayes | `MultinomialNB` | default |
| Neural Network | `MLPClassifier` | one hidden layer of 64 units, `max_iter=50`, early stopping |

## 6. Results

Test set (20,000 rows):

| Model | Accuracy | Precision | Recall | Macro F1 | Weighted F1 |
|---|---|---|---|---|---|
| Logistic Regression | 90.79% | 0.9065 | 0.9079 | 0.4537 | 0.9071 |
| Decision Tree | 89.10% | 0.8904 | 0.8910 | 0.4449 | 0.8899 |
| Naive Bayes | 87.32% | 0.8730 | 0.8732 | 0.4366 | 0.8728 |
| Neural Network (MLP) | **92.83%** | 0.9270 | 0.9283 | 0.4642 | 0.9277 |

**Notes:**

- The Neural Network had the best accuracy. **Logistic Regression** is the one used in the web
  app: it is close in accuracy, much faster, and its coefficients let us show which words
  influenced each prediction.
- **Macro F1 is much lower than accuracy (about 0.45).** The dataset is imbalanced: most
  accidents are Severity 2, so the models do well on that class and poorly on the rare
  classes 1 and 4. Accuracy alone makes the models look better than they are on rare cases.

## 7. Web app

Located in `web-app/`. Backend: Flask (`app.py`). Frontend: plain HTML/CSS/JavaScript
(`frontend/`), with Leaflet for the map and Three.js for the 3D view.

The page has four sections:

1. **Enter an accident:** Street, City, State, Weather_Condition (the same four columns as the notebook).
2. **Prediction:** the predicted severity, the probability of each class, and the words that
   pushed the prediction most (coefficient × TF-IDF weight).
3. **Simulator:** a US map with a marker at the accident location, next to a 3D scene built
   from real data around that point: the road's real shape, a satellite photo as the ground,
   and nearby streets and buildings from OpenStreetMap.
4. **How we built the model:** a summary of the notebook steps and the model comparison.

**Model file:** `web-app/model/logistic_regression_model.pkl`. It is a scikit-learn
`Pipeline(TfidfVectorizer(max_features=30000) → LogisticRegression(solver='saga'))`.
The app also accepts the two files the current notebook saves (`logistic_regression_model.pkl`
and `tfidf_vectorizer.pkl`, with `max_features=50000`) and joins them into a pipeline itself.

**External services** (all free, no API key, need internet):

| Service | Used for |
|---|---|
| Photon (OpenStreetMap) | Finding the accident location from street/city/state |
| OSRM | The real shape of the road |
| OpenFreeMap | Buildings and streets around the point |
| Esri World Street Map / World Imagery | Map tiles and satellite photo |

Without internet, prediction still works; the map and 3D view fall back to simpler versions.

## 8. API reference

| Method | Path | Description |
|---|---|---|
| GET | `/` | The web page |
| GET | `/api/health` | Model status and vocabulary size |
| GET | `/api/project` | Numbers from the notebook (dataset, model results) |
| POST | `/api/predict` | Predict severity for one accident |
| GET | `/api/locate?street=&city=&state=` | Location of the accident for the map |
| GET | `/api/road?lat=&lng=` | Shape of the road (~600 m) at that point |
| GET | `/api/area?lat=&lng=` | Buildings and streets around that point |

**Example: `POST /api/predict`**

Request:

```json
{"Street": "I-95 N", "City": "Miami", "State": "FL", "Weather_Condition": "Heavy Rain"}
```

Response (shortened):

```json
{
  "severity": 3,
  "label": "High",
  "description": "Serious accident, long delay to traffic.",
  "confidence": 0.8339,
  "input_text": "I-95 N Miami FL Heavy Rain",
  "known_words": 5,
  "probabilities": {"1": 0.0007, "2": 0.1573, "3": 0.8339, "4": 0.0081},
  "top_words": [{"word": "rain", "weight": 1.863}, {"word": "fl", "weight": -0.649}, ...]
}
```

At least one of the four fields must be filled in, otherwise the API returns `400`.

## 9. How to run

### Web app

Easy way: double-click `web-app/Start App.command` (Mac) or `web-app/Start App (Windows).bat`.
The first run installs the libraries (about a minute) and opens the browser.

Manual way:

```bash
cd web-app
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:8000.

> `scikit-learn` must be version **1.9.1**, the version the model was saved with.

### Notebook

1. Download the dataset into `data/`.
2. Install `pandas numpy matplotlib scikit-learn==1.9.1 joblib jupyter`.
3. Open `notebooks/us_accident_severity_prediction.ipynb` and run all cells.
4. The trained model and vectorizer are saved to `notebooks/models/`. To use them in the app,
   copy both `.pkl` files into `web-app/model/`.

## 10. Limitations and future work

- **Class imbalance:** rare severities (1 and 4) are predicted poorly. Class weights
  (`class_weight='balanced'`), oversampling (e.g. SMOTE) or undersampling could help.
- **Only 100,000 rows** of the ~7.7 million available were used. Training on more data would
  likely improve results.
- **Only four text columns** are used. Numeric columns that were cleaned in the notebook
  (temperature, visibility, wind speed, time of day, road features like junctions and traffic
  signals) could be added as features.
- **Random split:** the split is random, not by time, so the test set comes from the same
  period as the training data.
- The Neural Network was the most accurate; it could be used in the app instead, at the cost of
  losing the per-word explanation.
