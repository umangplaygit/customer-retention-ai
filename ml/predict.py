"""Churn prediction CLI and persistent worker for CustomerTech India.

Modes:
1. Single profile via --json '{"tenure": 2, ...}'
2. Single profile via stdin JSON
3. Batch CSV scoring via --batch <path/to/file.csv>
4. Persistent line-delimited JSON worker via --server (for <20ms Node.js API latency)
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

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

DEFAULTS: dict[str, Any] = {
    "gender": "Female",
    "SeniorCitizen": 0,
    "Partner": "No",
    "Dependents": "No",
    "tenure": 12,
    "PhoneService": "Yes",
    "MultipleLines": "No",
    "InternetService": "Fiber optic",
    "OnlineSecurity": "No",
    "OnlineBackup": "No",
    "DeviceProtection": "No",
    "TechSupport": "No",
    "StreamingTV": "No",
    "StreamingMovies": "No",
    "Contract": "Month-to-month",
    "PaperlessBilling": "Yes",
    "PaymentMethod": "Electronic check",
    "MonthlyCharges": 70.0,
    "TotalCharges": None,
}

MODEL_PATH = Path(__file__).resolve().parent / "churn_pipeline_v1.joblib"


def normalize_record(record: dict[str, Any]) -> dict[str, Any]:
    row = dict(DEFAULTS)
    for key in ALL_FEATURES:
        if key in record:
            val = record[key]
            if val is None or pd.isna(val):
                continue
            if isinstance(val, str) and val.strip() == "":
                continue
            row[key] = val

    row["SeniorCitizen"] = int(float(row["SeniorCitizen"]))
    row["tenure"] = int(round(float(row["tenure"])))
    row["MonthlyCharges"] = float(row["MonthlyCharges"])

    raw_total = row.get("TotalCharges")
    if raw_total is None or pd.isna(raw_total) or str(raw_total).strip() == "":
        row["TotalCharges"] = round(row["MonthlyCharges"] * max(row["tenure"], 0), 2)
    else:
        try:
            parsed_total = float(raw_total)
            row["TotalCharges"] = (
                parsed_total
                if math.isfinite(parsed_total) and parsed_total >= 0
                else round(row["MonthlyCharges"] * max(row["tenure"], 0), 2)
            )
        except (ValueError, TypeError):
            row["TotalCharges"] = round(row["MonthlyCharges"] * max(row["tenure"], 0), 2)

    # Consistent internet service add-on defaults
    if row["InternetService"] == "No":
        for addon in [
            "OnlineSecurity",
            "OnlineBackup",
            "DeviceProtection",
            "TechSupport",
            "StreamingTV",
            "StreamingMovies",
        ]:
            row[addon] = "No internet service"
    if row["PhoneService"] == "No":
        row["MultipleLines"] = "No phone service"
    return row


def classify_risk(probability: float) -> tuple[str, str, str]:
    if probability > 0.65:
        return (
            "High",
            "High Risk",
            "Trigger priority callback and offer 12-month contract discount (15% off to convert from Month-to-month to 1-year plan + complimentary Tech Support check-in).",
        )
    if probability >= 0.35:
        return (
            "Medium",
            "Medium Risk",
            "Send personalized loyalty check-in, highlight value-added Security/Tech Support bundles, and invite customer to opt into automated billing credit.",
        )
    return (
        "Low",
        "Low Risk",
        "Maintain standard engagement cadence and consider cross-selling premium add-ons or referral incentives during next billing cycle.",
    )


def extract_drivers(row: dict[str, Any]) -> list[dict[str, str]]:
    drivers: list[dict[str, str]] = []
    if row["Contract"] == "Month-to-month":
        drivers.append({"factor": "Month-to-month Contract", "impact": "high", "detail": "No long-term commitment increases switching risk."})
    elif row["Contract"] == "Two year":
        drivers.append({"factor": "Two-year Contract", "impact": "protective", "detail": "Strong commitment lowers attrition likelihood."})

    if row["tenure"] <= 12:
        drivers.append({"factor": f"Short Tenure ({row['tenure']} mo)", "impact": "high", "detail": "First-year customers face elevated onboarding churn."})
    elif row["tenure"] >= 37:
        drivers.append({"factor": f"Long Tenure ({row['tenure']} mo)", "impact": "protective", "detail": "Established relationship strongly supports retention."})

    if row["MonthlyCharges"] >= 75:
        drivers.append({"factor": f"High Monthly Charges (${row['MonthlyCharges']:.2f})", "impact": "medium", "detail": "Elevated bill increases price sensitivity."})

    if row["PaymentMethod"] == "Electronic check":
        drivers.append({"factor": "Electronic Check Payment", "impact": "medium", "detail": "Manual payment method correlates with higher billing friction."})

    if row["TechSupport"] == "No" and row["InternetService"] != "No":
        drivers.append({"factor": "No Tech Support Add-on", "impact": "medium", "detail": "Missing support bundle raises unresolved-issue frustration."})

    if row["OnlineSecurity"] == "No" and row["InternetService"] != "No":
        drivers.append({"factor": "No Online Security", "impact": "medium", "detail": "Lower ecosystem stickiness without security add-on."})

    if row["InternetService"] == "Fiber optic":
        drivers.append({"factor": "Fiber Optic Plan", "impact": "medium", "detail": "Premium fiber segment shows higher competitive switching."})

    if not drivers:
        drivers.append({"factor": "Balanced Account Profile", "impact": "protective", "detail": "No extreme churn indicators detected."})
    return drivers[:5]


def predict_single(pipeline: Any, payload: dict[str, Any]) -> dict[str, Any]:
    start = time.perf_counter()
    normalized = normalize_record(payload)
    df = pd.DataFrame([normalized], columns=ALL_FEATURES)
    prob = float(pipeline.predict_proba(df)[0, 1])
    pred_label = "Churned" if prob >= 0.5 else "Retained"
    tier, risk_label, action = classify_risk(prob)
    elapsed_ms = (time.perf_counter() - start) * 1000.0

    return {
        "churn_probability": round(prob, 4),
        "churn_probability_pct": round(prob * 100.0, 1),
        "churn_prediction": pred_label,
        "risk_tier": tier,
        "risk_label": risk_label,
        "recommended_action": action,
        "risk_drivers": extract_drivers(normalized),
        "model_version": "v1.0",
        "latency_ms": round(elapsed_ms, 2),
    }


def predict_batch(pipeline: Any, csv_path: Path) -> dict[str, Any]:
    start = time.perf_counter()
    raw_df = pd.read_csv(csv_path)
    total_rows = int(len(raw_df))
    if total_rows == 0:
        raise ValueError("Uploaded CSV contains zero data rows.")

    duplicate_ids = int(raw_df.duplicated(subset=["customerID"]).sum()) if "customerID" in raw_df.columns else 0
    missing_cells = int(raw_df.isna().sum().sum())

    blank_total_charges = 0
    if "TotalCharges" in raw_df.columns:
        blank_total_charges = int((raw_df["TotalCharges"].astype(str).str.strip() == "").sum())
        missing_cells += blank_total_charges
        raw_df["TotalCharges"] = pd.to_numeric(raw_df["TotalCharges"], errors="coerce")

    churn_dist = None
    if "Churn" in raw_df.columns:
        churn_yes = int((raw_df["Churn"].astype(str).str.strip().str.lower() == "yes").sum())
        churn_dist = {
            "churned": churn_yes,
            "retained": total_rows - churn_yes,
            "churn_rate_pct": round(churn_yes / total_rows * 100.0, 2),
        }

    records = raw_df.to_dict(orient="records")
    normalized_rows = [normalize_record(rec) for rec in records]
    X_batch = pd.DataFrame(normalized_rows, columns=ALL_FEATURES)
    probs = pipeline.predict_proba(X_batch)[:, 1]

    scored_rows = []
    tier_counts = {"High": 0, "Medium": 0, "Low": 0}
    for idx, (raw_rec, norm_rec, prob_val) in enumerate(zip(records, normalized_rows, probs)):
        prob = float(prob_val)
        tier, risk_label, action = classify_risk(prob)
        tier_counts[tier] += 1
        cid = str(raw_rec.get("customerID") or f"CUST-{idx + 1:05d}")
        scored_rows.append(
            {
                "customerID": cid,
                "Contract": norm_rec["Contract"],
                "tenure": norm_rec["tenure"],
                "MonthlyCharges": round(float(norm_rec["MonthlyCharges"]), 2),
                "TotalCharges": round(float(norm_rec["TotalCharges"]), 2),
                "PaymentMethod": norm_rec["PaymentMethod"],
                "TechSupport": norm_rec["TechSupport"],
                "churn_probability": round(prob, 4),
                "churn_probability_pct": round(prob * 100.0, 1),
                "churn_prediction": "Churned" if prob >= 0.5 else "Retained",
                "risk_tier": tier,
                "risk_label": risk_label,
                "recommended_action": action,
            }
        )

    # Sort highest risk first
    scored_rows.sort(key=lambda r: r["churn_probability"], reverse=True)
    elapsed_ms = (time.perf_counter() - start) * 1000.0

    avg_monthly = float(np.mean([r["MonthlyCharges"] for r in scored_rows])) if scored_rows else 0.0
    high_risk_mrr = sum(r["MonthlyCharges"] for r in scored_rows if r["risk_tier"] == "High")

    return {
        "summary": {
            "row_count": total_rows,
            "duplicate_ids": duplicate_ids,
            "missing_values": missing_cells,
            "blank_total_charges_cleaned": blank_total_charges,
            "avg_monthly_charges": round(avg_monthly, 2),
            "high_risk_mrr": round(high_risk_mrr, 2),
            "churn_distribution": churn_dist,
            "risk_tiers": tier_counts,
            "latency_ms": round(elapsed_ms, 2),
        },
        "scored_rows": scored_rows,
    }


def run_worker_loop(pipeline: Any) -> None:
    """Line-delimited JSON worker for fast Node.js API inference."""
    sys.stdout.write(json.dumps({"ready": True, "model_version": "v1.0"}) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            req_id = req.get("id")
            mode = req.get("mode", "predict")
            if mode == "predict":
                result = predict_single(pipeline, req.get("payload", {}))
            elif mode == "batch":
                result = predict_batch(pipeline, Path(req["csv_path"]))
            elif mode == "ping":
                result = {"status": "ok", "model_loaded": True}
            else:
                raise ValueError(f"Unknown mode: {mode}")
            resp = {"id": req_id, "ok": True, "result": result}
        except Exception as exc:
            resp = {"id": req.get("id") if isinstance(locals().get("req"), dict) else None, "ok": False, "error": str(exc)}
        sys.stdout.write(json.dumps(resp, allow_nan=False) + "\n")
        sys.stdout.flush()


def main() -> None:
    parser = argparse.ArgumentParser(description="CustomerTech India Churn Prediction CLI")
    parser.add_argument("--json", type=str, help="JSON string representing a single customer profile")
    parser.add_argument("--batch", type=str, help="Path to CSV file for batch scoring")
    parser.add_argument("--server", action="store_true", help="Run persistent JSON-lines worker on stdin/stdout")
    parser.add_argument("--model", type=str, default=str(MODEL_PATH), help="Path to joblib model pipeline")
    args = parser.parse_args()

    model_file = Path(args.model)
    if not model_file.exists():
        print(json.dumps({"error": f"Model artifact not found: {model_file}"}), file=sys.stderr)
        sys.exit(1)

    pipeline = joblib.load(model_file)

    if args.server:
        run_worker_loop(pipeline)
        return

    if args.batch:
        result = predict_batch(pipeline, Path(args.batch))
        print(json.dumps(result))
        return

    if args.json:
        payload = json.loads(args.json)
    else:
        raw = sys.stdin.read().strip()
        if not raw:
            print(json.dumps({"error": "No JSON input provided. Pass --json '...' or pipe JSON to stdin."}), file=sys.stderr)
            sys.exit(1)
        payload = json.loads(raw)

    result = predict_single(pipeline, payload)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
