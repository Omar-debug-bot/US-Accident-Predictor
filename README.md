# US Accident Severity Predictor

AI course project (Semester 4, Introduction to Artificial Intelligence): predicting the
severity (1–4) of US traffic accidents with machine learning, trained on the Kaggle
**US Accidents (2016–2023)** dataset. It comes with a web app that makes live predictions
and shows the accident on a map and in 3D.

📄 **Full documentation:** [docs/Predicting_US_Accident_Severity_with_Machine_Learning.md](docs/Predicting_US_Accident_Severity_with_Machine_Learning.md) (data preparation, models, results, API, limitations)

## Repository structure

```
US-Accident-Predictor/
├── notebooks/
│   └── us_accident_severity_prediction.ipynb   # data cleaning, TF-IDF, 4 models, evaluation
├── web-app/                                    # Flask app that serves the trained model
│   ├── app.py, area3d.py
│   ├── model/logistic_regression_model.pkl
│   ├── frontend/                               # HTML / CSS / JS (map + 3D view)
│   ├── Start App.command, Start App (Windows).bat
│   └── requirements.txt
├── docs/
│   ├── Predicting_US_Accident_Severity_with_Machine_Learning.md     # full project documentation
│   └── Predicting_US_Accident_Severity_with_Machine_Learning.pptx   # project presentation
└── data/                                       # put the Kaggle CSV here (not committed)
```

## Model

`Pipeline(TfidfVectorizer(max_features=30000) -> LogisticRegression(saga))` on
`Street + City + State + Weather_Condition` joined into one text. Output: Severity 1–4.

## Run the web app

**Easy way:** double-click `web-app/Start App.command` (Mac) or `web-app/Start App (Windows).bat` (Windows).

**Manual way:**

```bash
cd web-app
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Then open http://127.0.0.1:8000. More details are in [web-app/README.md](web-app/README.md).

## Re-train the model

1. Download the dataset into `data/` (see [data/README.md](data/README.md)).
2. Install `pandas`, `numpy`, `matplotlib`, `scikit-learn==1.9.1`, `joblib` and Jupyter.
3. Open `notebooks/us_accident_severity_prediction.ipynb` and run all cells.
