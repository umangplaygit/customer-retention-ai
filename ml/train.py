"""Train Logistic Regression baseline and Random Forest final model for CustomerTech India churn prediction.

Outputs:
- /ml/churn_pipeline_v1.joblib
- /ml/model_metadata.json
- /docs/confusion_matrix.png
- /docs/churn_by_contract.png
- /docs/tenure_distribution.png
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

NUMERIC_FEATURES = ["SeniorCitizen", "tenure", "MonthlyCharges", "TotalCharges"]
CATEGORICAL_FEATURES = [
    "gender",
    "Partner",
    "Dependents",
    "PhoneService",
    "MultipleLines",
    "InternetService",
    "OnlineSecurity",
    "OnlineBackup",
    "DeviceProtection",
    "TechSupport",
    "StreamingTV",
    "StreamingMovies",
    "Contract",
    "PaperlessBilling",
    "PaymentMethod",
]
ALL_FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES


def build_preprocessor() -> ColumnTransformer:
    numeric_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            (
                "encoder",
                OneHotEncoder(drop="first", handle_unknown="ignore", sparse_output=False),
            ),
        ]
    )
    return ColumnTransformer(
        transformers=[
            ("num", numeric_pipeline, NUMERIC_FEATURES),
            ("cat", categorical_pipeline, CATEGORICAL_FEATURES),
        ],
        remainder="drop",
    )


def evaluate_model(name: str, model: Pipeline, X_test: pd.DataFrame, y_test: pd.Series) -> dict:
    y_pred = model.predict(X_test)
    y_proba = model.predict_proba(X_test)[:, 1]
    cm = confusion_matrix(y_test, y_pred)
    tn, fp, fn, tp = cm.ravel()

    metrics = {
        "name": name,
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, y_proba)), 4),
        "confusion_matrix": {
            "tn": int(tn),
            "fp": int(fp),
            "fn": int(fn),
            "tp": int(tp),
        },
        "test_support": {
            "total": int(len(y_test)),
            "retained": int((y_test == 0).sum()),
            "churned": int((y_test == 1).sum()),
        },
    }

    print(f"\n=== {name} (Held-out Test Set: {len(y_test)} rows) ===")
    print(f"  Accuracy : {metrics['accuracy'] * 100:.2f}%")
    print(f"  Precision: {metrics['precision'] * 100:.2f}%")
    print(f"  Recall   : {metrics['recall'] * 100:.2f}%")
    print(f"  F1-Score : {metrics['f1_score'] * 100:.2f}%")
    print(f"  ROC-AUC  : {metrics['roc_auc']:.4f}")
    print(f"  Confusion Matrix -> TN: {tn}, FP: {fp}, FN: {fn}, TP: {tp}")
    return metrics


def export_charts(df: pd.DataFrame, cm_dict: dict, docs_dir: Path) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import seaborn as sns

    docs_dir.mkdir(parents=True, exist_ok=True)
    sns.set_theme(style="whitegrid", font_scale=1.0)
    navy = "#0F2942"
    teal = "#0D9488"
    coral = "#E11D48"

    # 1. Confusion Matrix
    cm_arr = np.array([[cm_dict["tn"], cm_dict["fp"]], [cm_dict["fn"], cm_dict["tp"]]])
    total = cm_arr.sum()
    annot = np.array([
        [f"{cm_dict['tn']}\n({cm_dict['tn']/total*100:.1f}%)\nTN", f"{cm_dict['fp']}\n({cm_dict['fp']/total*100:.1f}%)\nFP"],
        [f"{cm_dict['fn']}\n({cm_dict['fn']/total*100:.1f}%)\nFN", f"{cm_dict['tp']}\n({cm_dict['tp']/total*100:.1f}%)\nTP"],
    ])
    fig, ax = plt.subplots(figsize=(6.8, 5.4), dpi=180)
    sns.heatmap(
        cm_arr,
        annot=annot,
        fmt="",
        cmap="Blues",
        cbar=False,
        xticklabels=["Predicted Retained", "Predicted Churned"],
        yticklabels=["Actual Retained", "Actual Churned"],
        annot_kws={"size": 12, "weight": "bold"},
        linewidths=2,
        linecolor="white",
        ax=ax,
    )
    ax.set_title("Random Forest Test-Set Confusion Matrix (n = 1,409)", fontsize=13, fontweight="bold", color=navy, pad=14)
    ax.set_xlabel("Model Prediction", fontsize=11, color=navy, labelpad=10)
    ax.set_ylabel("Ground Truth Label", fontsize=11, color=navy, labelpad=10)
    fig.tight_layout()
    fig.savefig(docs_dir / "confusion_matrix.png", dpi=180)
    plt.close(fig)

    # 2. Churn by Contract Type (Stacked bar + churn rate annotation)
    contract_order = ["Month-to-month", "One year", "Two year"]
    ct = pd.crosstab(df["Contract"], df["Churn"]).reindex(contract_order)
    if "No" not in ct.columns:
        ct["No"] = 0
    if "Yes" not in ct.columns:
        ct["Yes"] = 0

    fig, ax = plt.subplots(figsize=(7.6, 5.0), dpi=180)
    x = np.arange(len(contract_order))
    retained_vals = ct["No"].values
    churned_vals = ct["Yes"].values
    totals = retained_vals + churned_vals
    churn_rates = np.where(totals > 0, churned_vals / totals * 100, 0.0)

    ax.bar(x, retained_vals, width=0.56, label="Retained", color=teal)
    ax.bar(x, churned_vals, width=0.56, bottom=retained_vals, label="Churned", color=coral)

    for i, (tot, rate, ch) in enumerate(zip(totals, churn_rates, churned_vals)):
        ax.text(i, tot + 95, f"{rate:.1f}% Churn\n({ch:,} / {tot:,})", ha="center", va="bottom", fontsize=10, fontweight="bold", color=navy)

    ax.set_xticks(x)
    ax.set_xticklabels(contract_order, fontsize=11, color=navy)
    ax.set_ylabel("Number of Customers", fontsize=11, color=navy)
    ax.set_title("Customer Churn by Contract Type (CustomerTech India)", fontsize=13, fontweight="bold", color=navy, pad=14)
    ax.set_ylim(0, max(totals) * 1.22)
    ax.legend(frameon=True, loc="upper right")
    sns.despine(ax=ax)
    fig.tight_layout()
    fig.savefig(docs_dir / "churn_by_contract.png", dpi=180)
    plt.close(fig)

    # 3. Tenure Distribution (Histogram + KDE)
    fig, ax = plt.subplots(figsize=(7.8, 5.0), dpi=180)
    retained_tenure = df.loc[df["Churn"] == "No", "tenure"]
    churned_tenure = df.loc[df["Churn"] == "Yes", "tenure"]

    sns.histplot(retained_tenure, bins=24, kde=True, stat="density", color=teal, alpha=0.45, label="Retained", ax=ax)
    sns.histplot(churned_tenure, bins=24, kde=True, stat="density", color=coral, alpha=0.50, label="Churned", ax=ax)
    ax.axvline(12, color=navy, linestyle="--", linewidth=1.4, label="12-Month Early-Risk Threshold")
    ax.set_xlabel("Customer Tenure (Months)", fontsize=11, color=navy)
    ax.set_ylabel("Density", fontsize=11, color=navy)
    ax.set_title("Tenure Distribution: Churned vs. Retained Customers", fontsize=13, fontweight="bold", color=navy, pad=14)
    ax.legend(frameon=True, loc="upper center")
    sns.despine(ax=ax)
    fig.tight_layout()
    fig.savefig(docs_dir / "tenure_distribution.png", dpi=180)
    plt.close(fig)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train CustomerTech India churn models")
    parser.add_argument("--no-charts", action="store_true", help="Skip matplotlib/seaborn PNG chart export")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    data_path = root / "data" / "customer_churn.csv"
    ml_dir = root / "ml"
    docs_dir = root / "docs"

    if not data_path.exists():
        raise FileNotFoundError(f"Dataset not found at {data_path}. Run ml/generate_data.py first.")

    raw_df = pd.read_csv(data_path)
    raw_rows = len(raw_df)
    duplicate_ids = int(raw_df.duplicated(subset=["customerID"]).sum())
    df = raw_df.drop_duplicates(subset=["customerID"]).copy()

    # Count whitespace/non-numeric strings in TotalCharges before coercing
    blank_total_charges = int(df["TotalCharges"].isna().sum() + (df["TotalCharges"].astype(str).str.strip() == "").sum())
    df["TotalCharges"] = pd.to_numeric(df["TotalCharges"], errors="coerce")

    # Separate target & features (exclude customerID PII/identifier)
    X = df[ALL_FEATURES].copy()
    y = (df["Churn"].astype(str).str.strip().str.lower() == "yes").astype(int)

    # Stratified 80/20 split BEFORE fitting imputers, scalers, or encoders
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, stratify=y, random_state=42
    )

    print(f"Dataset loaded: {raw_rows:,} rows ({duplicate_ids} duplicates removed)")
    print(f"Blank/coerced TotalCharges values detected: {blank_total_charges}")
    print(f"Overall Churn Rate: {y.mean() * 100:.2f}% ({int(y.sum()):,} / {len(y):,})")
    print(f"Train size: {len(X_train):,} | Test size: {len(X_test):,}")

    # 1. Baseline Logistic Regression Pipeline
    lr_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            (
                "classifier",
                LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42),
            ),
        ]
    )
    lr_pipeline.fit(X_train, y_train)
    lr_metrics = evaluate_model("Logistic Regression (Baseline)", lr_pipeline, X_test, y_test)

    # 2. Final Random Forest Classifier Pipeline
    rf_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=200,
                    max_depth=10,
                    class_weight="balanced",
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    rf_pipeline.fit(X_train, y_train)
    rf_metrics = evaluate_model("Random Forest Classifier (Final Model)", rf_pipeline, X_test, y_test)

    # Extract top feature importances
    preprocessor = rf_pipeline.named_steps["preprocessor"]
    classifier = rf_pipeline.named_steps["classifier"]
    feature_names = preprocessor.get_feature_names_out()
    cleaned_names = [
        fn.replace("num__", "").replace("cat__", "") for fn in feature_names
    ]
    importances = sorted(
        [
            {"feature": name, "importance": round(float(val), 4)}
            for name, val in zip(cleaned_names, classifier.feature_importances_)
        ],
        key=lambda d: d["importance"],
        reverse=True,
    )[:12]

    # Save model pipeline artifact
    model_path = ml_dir / "churn_pipeline_v1.joblib"
    joblib.dump(rf_pipeline, model_path)
    print(f"\nSaved final model pipeline -> {model_path}")

    # Compute segment summary for metadata
    churn_flag = y
    contract_summary = {}
    for c, grp in df.groupby("Contract"):
        g_churn = (grp["Churn"] == "Yes").sum()
        contract_summary[str(c)] = {
            "total": int(len(grp)),
            "churned": int(g_churn),
            "churn_rate_pct": round(float(g_churn / len(grp) * 100), 2),
        }

    buckets = pd.cut(df["tenure"], bins=[-1, 12, 36, 100], labels=["0-12m", "13-36m", "37+m"])
    tenure_summary = {}
    for b, grp in df.groupby(buckets, observed=False):
        g_churn = (grp["Churn"] == "Yes").sum()
        tenure_summary[str(b)] = {
            "total": int(len(grp)),
            "churned": int(g_churn),
            "churn_rate_pct": round(float(g_churn / len(grp) * 100), 2),
        }

    metadata = {
        "model_version": "v1.0",
        "selected_model": "RandomForestClassifier",
        "hyperparameters": {
            "n_estimators": 200,
            "max_depth": 10,
            "class_weight": "balanced",
            "random_state": 42,
        },
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "rows": int(len(df)),
            "duplicates_removed": duplicate_ids,
            "blank_total_charges_coerced": blank_total_charges,
            "churned_count": int(churn_flag.sum()),
            "retained_count": int((churn_flag == 0).sum()),
            "overall_churn_rate_pct": round(float(churn_flag.mean() * 100), 2),
            "arpu": round(float(df["MonthlyCharges"].mean()), 2),
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
            "contract_summary": contract_summary,
            "tenure_summary": tenure_summary,
        },
        "models": {
            "logistic_regression": lr_metrics,
            "random_forest": rf_metrics,
        },
        "top_features": importances,
    }

    metadata_path = ml_dir / "model_metadata.json"
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"Saved model metadata -> {metadata_path}")

    # Export PNG visualizations to /docs/ unless skipped (e.g. lightweight Docker build)
    if args.no_charts:
        print("Skipping chart export (--no-charts).")
    else:
        export_charts(df, rf_metrics["confusion_matrix"], docs_dir)
        print(f"Exported charts to {docs_dir}: confusion_matrix.png, churn_by_contract.png, tenure_distribution.png")


if __name__ == "__main__":
    main()
