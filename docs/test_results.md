# Automated Functional Test Results

- **Project**: AI-Powered Customer Intelligence and Retention Platform (CustomerTech India)
- **Executed At**: `2026-12-25T12:01:28.024Z`
- **API Base URL**: `http://localhost:4000`
- **Result Summary**: **5 / 5 PASSED (100%)**

## Functional Test Matrix (TC-01 through TC-05)

| Test ID | Scenario | Expected Result | Actual Result | Latency | Status |
| :--- | :--- | :--- | :--- | ---: | :---: |
| **TC-05** | GET /api/v1/health (Liveness & Model Readiness) | HTTP 200 OK, status='ok', model_loaded=true | HTTP 200 — {"status":"ok","model_loaded":true,"worker_ready":true,"version":"v1.0","uptime_seconds":6} (50.84 ms) | 50.84 ms | **PASS** |
| **TC-01** | POST /api/v1/predict/batch (Upload valid 7,043-row CSV with whitespace TotalCharges) | HTTP 200, 7,043 rows parsed, 11 blank TotalCharges cleaned, summary KPIs & CSV export returned | HTTP 200 — 7043 rows scored; 11 blank TotalCharges cleaned; 25.37% churn rate; Risk Tiers High=1846, Medium=1379, Low=3818 (418.02 ms) | 418.02 ms | **PASS** |
| **TC-02** | POST /api/v1/predict (High-risk profile: Month-to-month, tenure=2, MonthlyCharges=85) | HTTP 200, probability > 65%, High Risk badge, latency < 500 ms (NFR-01) | HTTP 200 — 91.6% (0.916) High Risk; prediction=Churned; action="Trigger priority callback and offer 12-month contract discount (15% off to convert from Month-to-month to 1-year plan + complimentary Tech Support check-in)." (48.83 ms) | 48.83 ms | **PASS** |
| **TC-03** | POST /api/v1/predict (Low-risk profile: Two year, tenure=60, MonthlyCharges=45) | HTTP 200, probability < 35%, Low Risk badge, latency < 500 ms (NFR-01) | HTTP 200 — 7% (0.0703) Low Risk; prediction=Retained (43.36 ms) | 43.36 ms | **PASS** |
| **TC-04** | POST /api/v1/predict (Negative MonthlyCharges: -50) | HTTP 422 Unprocessable Entity validation error | HTTP 422 — {"error":"Validation failed","details":[{"field":"MonthlyCharges","message":"MonthlyCharges must be greater than 0."}]} (2.21 ms) | 2.21 ms | **PASS** |

## Real ML Model Evaluation Metrics (`ml/train.py`)

- **Dataset**: `data/customer_churn.csv` (7,043 rows, 11 whitespace `TotalCharges` rows coerced & imputed, 25.37% churn, ARPU $71.82)
- **Split**: 80% Train (5,634) / 20% Test (1,409), Stratified (`random_state=42`)

| Metric | Logistic Regression (Baseline) | Random Forest Classifier (Final Model) |
| :--- | ---: | ---: |
| Accuracy | 78.92% | **78.92%** |
| Precision (Churn) | 55.95% | **56.31%** |
| Recall (Churn) | 80.17% | **75.98%** |
| F1-Score (Churn) | 65.90% | **64.68%** |
| ROC-AUC | 0.8717 | **0.8663** |

### Random Forest Confusion Matrix (n = 1,409)

- **True Negatives (TN)**: 840
- **False Positives (FP)**: 211
- **False Negatives (FN)**: 86
- **True Positives (TP)**: 272

### Defect Resolution Note (Activity 11)

- **Defect Observed**: Raw CSV uploads containing blank whitespace strings (`' '`) in `TotalCharges` for newly onboarded `tenure = 0` customers raise cast exceptions during numeric conversion.
- **Fix Verified**: `ml/train.py` and `ml/predict.py` apply `pd.to_numeric(..., errors='coerce')` followed by median imputation strictly inside the scikit-learn `Pipeline` (and safe fallback imputation in prediction normalization). TC-01 confirmed all 11 blank `TotalCharges` entries were cleaned with HTTP 200 and zero errors.

## Generated Evidence Artifacts (`/docs/`)

- `docs/architecture.svg` — 3-tier React + Node.js + Python ML architecture diagram
- `docs/confusion_matrix.png` — Random Forest test-set confusion matrix
- `docs/churn_by_contract.png` — Contract type stacked churn bar chart
- `docs/tenure_distribution.png` — Tenure KDE/histogram comparison
- `docs/ui_overview_dashboard.png` — Executive Overview Dashboard live UI screenshot (1440px @2x)
- `docs/ui_predict_high_risk.png` — Predict Churn Risk High-Risk preset + live What-If simulator (`92.0% → 47.7%`, `−44.3 pp`)
- `docs/ui_predict_low_risk.png` — Predict Churn Risk Low-Risk preset UI screenshot (TC-03: 3.5% Low Risk)
- `docs/ui_batch_profiler.png` — Batch CSV Profiler, Risk Distribution Bar & MRR at Stake UI screenshot (150-row sample)
- `docs/ui_customer_detail_modal.png` — Native accessible `<dialog>` customer detail modal & full playbook (Account 2799-ZQRAC)
- `docs/test_results.md` — This automated verification log
