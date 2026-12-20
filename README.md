# US Accident Severity Predictor

AI course project (Semester 4, Introduction to Artificial Intelligence): predicting the
severity (1–4) of US traffic accidents with machine learning, trained on the Kaggle
**US Accidents (2016–2023)** dataset.

## What's in this repository

| Path | What it is |
|------|------------|
| `ai_organizedfinalll.ipynb` | Notebook: load and clean the data, split, TF-IDF, train and compare 4 models, save the best one |
| `Predicting US accident severity with machine learning.pptx` | Project presentation |
| `accident-predictor/` | Web app (Flask backend + HTML/JS frontend with map and 3D accident view) that serves the trained model. See [its README](accident-predictor/README.md) |

## Model

`Pipeline(TfidfVectorizer(max_features=30000) -> LogisticRegression(saga))` on
`Street + City + State + Weather_Condition` joined into one text.

## Run the web app

```bash
cd accident-predictor
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Then open http://127.0.0.1:8000. On a Mac you can also double-click `accident-predictor/Start App.command`.

## Dataset

The dataset is not included (it is several GB). Download it from Kaggle:
[US Accidents (2016–2023)](https://www.kaggle.com/datasets/sobhanmoosavi/us-accidents)
and place the CSV next to the notebook to re-run training.
