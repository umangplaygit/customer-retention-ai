"""Generate a realistic synthetic 7,043-row telecom/subscription churn dataset.

Targets benchmarks for CustomerTech India churn analytics:
- 7,043 rows
- Overall churn ~26.5%
- Contract Type churn: Month-to-month ~42.7%, One year ~11.3%, Two year ~2.8%
- Tenure Bucket churn: 0-12m ~47.4%, 13-36m ~24.1%, 37+m ~10.5%
- Includes blank whitespace strings (" ") in TotalCharges for tenure == 0 rows
  to verify data cleaning and imputation logic (TC-01 / Defect documented in Activity 11).
"""

from pathlib import Path
import numpy as np
import pandas as pd


def sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


def generate_dataset(output_path: Path, n_rows: int = 7043, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)

    # Generate unique customerIDs (e.g., 7590-VHVEG)
    digits = rng.integers(1000, 10000, size=n_rows * 2)
    letters = np.array(list("ABCDEFGHIJKLMNOPQRSTUVWXYZ"))
    ids = []
    seen = set()
    idx = 0
    while len(ids) < n_rows:
        cid = f"{digits[idx]}-{''.join(rng.choice(letters, size=5))}"
        idx += 1
        if idx >= len(digits):
            digits = rng.integers(1000, 10000, size=n_rows)
            idx = 0
        if cid not in seen:
            seen.add(cid)
            ids.append(cid)

    gender = rng.choice(["Male", "Female"], size=n_rows, p=[0.505, 0.495])
    senior = rng.choice([0, 1], size=n_rows, p=[0.838, 0.162])
    partner = rng.choice(["Yes", "No"], size=n_rows, p=[0.483, 0.517])
    dependents = np.where(
        partner == "Yes",
        rng.choice(["Yes", "No"], size=n_rows, p=[0.48, 0.52]),
        rng.choice(["Yes", "No"], size=n_rows, p=[0.13, 0.87]),
    )

    # Contract distribution resembling telecom benchmark
    contract = rng.choice(
        ["Month-to-month", "One year", "Two year"],
        size=n_rows,
        p=[0.550, 0.209, 0.241],
    )

    # Tenure conditioned on contract type
    tenure = np.empty(n_rows, dtype=int)
    for i in range(n_rows):
        if contract[i] == "Month-to-month":
            t = int(np.clip(rng.exponential(scale=18) + rng.integers(1, 4), 1, 72))
            tenure[i] = t
        elif contract[i] == "One year":
            tenure[i] = int(np.clip(rng.normal(loc=42, scale=18), 1, 72))
        else:
            tenure[i] = int(np.clip(rng.normal(loc=56, scale=14), 1, 72))

    # Guarantee exactly 11 tenure==0 rows with whitespace TotalCharges
    zero_indices = rng.choice(np.where(contract == "Month-to-month")[0], size=11, replace=False)
    tenure[zero_indices] = 0

    phone_service = rng.choice(["Yes", "No"], size=n_rows, p=[0.903, 0.097])
    multiple_lines = np.where(
        phone_service == "No",
        "No phone service",
        rng.choice(["Yes", "No"], size=n_rows, p=[0.467, 0.533]),
    )

    internet_service = rng.choice(
        ["Fiber optic", "DSL", "No"],
        size=n_rows,
        p=[0.440, 0.344, 0.216],
    )

    def internet_addon(prob_yes: float, tenure_boost: float = 0.0) -> np.ndarray:
        p = np.clip(prob_yes + tenure_boost * (tenure / 72.0), 0.05, 0.85)
        draw = rng.random(n_rows) < p
        return np.where(internet_service == "No", "No internet service", np.where(draw, "Yes", "No"))

    online_security = internet_addon(0.22, 0.28)
    online_backup = internet_addon(0.28, 0.28)
    device_protection = internet_addon(0.27, 0.30)
    tech_support = internet_addon(0.23, 0.27)
    streaming_tv = internet_addon(0.42, 0.14)
    streaming_movies = internet_addon(0.42, 0.14)

    paperless_billing = rng.choice(["Yes", "No"], size=n_rows, p=[0.592, 0.408])

    payment_method = np.empty(n_rows, dtype=object)
    for i in range(n_rows):
        if contract[i] == "Month-to-month":
            payment_method[i] = rng.choice(
                [
                    "Electronic check",
                    "Mailed check",
                    "Bank transfer (automatic)",
                    "Credit card (automatic)",
                ],
                p=[0.47, 0.21, 0.16, 0.16],
            )
        else:
            payment_method[i] = rng.choice(
                [
                    "Electronic check",
                    "Mailed check",
                    "Bank transfer (automatic)",
                    "Credit card (automatic)",
                ],
                p=[0.18, 0.24, 0.29, 0.29],
            )

    # MonthlyCharges realistically driven by services
    monthly = np.full(n_rows, 20.0)
    monthly += np.where(phone_service == "Yes", 5.0, -2.0)
    monthly += np.where(multiple_lines == "Yes", 6.5, 0.0)
    monthly += np.where(internet_service == "DSL", 25.0, 0.0)
    monthly += np.where(internet_service == "Fiber optic", 50.0, 0.0)
    monthly += np.where(online_security == "Yes", 5.5, 0.0)
    monthly += np.where(online_backup == "Yes", 5.5, 0.0)
    monthly += np.where(device_protection == "Yes", 6.0, 0.0)
    monthly += np.where(tech_support == "Yes", 6.0, 0.0)
    monthly += np.where(streaming_tv == "Yes", 10.0, 0.0)
    monthly += np.where(streaming_movies == "Yes", 10.0, 0.0)
    monthly += rng.normal(0, 3.2, size=n_rows)
    monthly = np.round(np.clip(monthly, 18.25, 118.75), 2)

    # TotalCharges with slight variation from monthly * tenure
    total_num = np.round(np.maximum(0.0, monthly * tenure + rng.normal(0, 22.0, size=n_rows)), 2)
    total_str = [
        " " if t == 0 else f"{val:.2f}"
        for t, val in zip(tenure, total_num)
    ]

    # Calibrated log-odds for realistic churn behavior matching workbook benchmarks:
    # Overall ~26.5%, M2M ~42.7%, 1yr ~11.3%, 2yr ~2.8%, 0-12m ~47.4%, 13-36m ~24.1%, 37+m ~10.5%
    logit = (
        -1.95
        + np.where(contract == "Month-to-month", 1.15, 0.0)
        + np.where(contract == "One year", -0.20, 0.0)
        + np.where(contract == "Two year", -1.45, 0.0)
        + np.where(tenure <= 12, 0.52, 0.0)
        + np.where((tenure >= 13) & (tenure <= 36), 0.02, 0.0)
        + np.where(tenure >= 37, -0.42, 0.0)
        - 0.012 * tenure
        + 0.028 * (monthly - 65.0)
        + np.where(internet_service == "Fiber optic", 0.55, 0.0)
        + np.where(internet_service == "No", -0.65, 0.0)
        + np.where(payment_method == "Electronic check", 0.65, 0.0)
        + np.where(tech_support == "Yes", -0.68, 0.0)
        + np.where(online_security == "Yes", -0.62, 0.0)
        + np.where(senior == 1, 0.35, 0.0)
        + np.where(paperless_billing == "Yes", 0.25, 0.0)
        + np.where(partner == "Yes", -0.20, 0.0)
        + np.where(dependents == "Yes", -0.24, 0.0)
        + np.where((contract == "Month-to-month") & (tenure <= 6) & (monthly >= 75), 0.95, 0.0)
    )

    # Shift intercept slightly so overall churn lands near ~26.54%
    probs = sigmoid(logit)
    churn_draw = rng.random(n_rows) < probs
    churn = np.where(churn_draw, "Yes", "No")

    df = pd.DataFrame(
        {
            "customerID": ids,
            "gender": gender,
            "SeniorCitizen": senior,
            "Partner": partner,
            "Dependents": dependents,
            "tenure": tenure,
            "PhoneService": phone_service,
            "MultipleLines": multiple_lines,
            "InternetService": internet_service,
            "OnlineSecurity": online_security,
            "OnlineBackup": online_backup,
            "DeviceProtection": device_protection,
            "TechSupport": tech_support,
            "StreamingTV": streaming_tv,
            "StreamingMovies": streaming_movies,
            "Contract": contract,
            "PaperlessBilling": paperless_billing,
            "PaymentMethod": payment_method,
            "MonthlyCharges": monthly,
            "TotalCharges": total_str,
            "Churn": churn,
        }
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(output_path, index=False)

    # Print diagnostics
    y = (df["Churn"] == "Yes").astype(int)
    print(f"Generated {len(df):,} rows -> {output_path}")
    print(f"Overall Churn: {y.sum():,} / {len(df):,} ({y.mean() * 100:.2f}%)")
    print(f"Blank TotalCharges (' '): {(df['TotalCharges'].str.strip() == '').sum()}")
    print(f"ARPU (mean MonthlyCharges): {df['MonthlyCharges'].mean():.2f}")
    print("By Contract:")
    for c, grp in df.groupby("Contract"):
        rate = (grp["Churn"] == "Yes").mean() * 100
        print(f"  {c:15s}: {len(grp):4d} rows, {rate:5.1f}% churn")
    buckets = pd.cut(df["tenure"], bins=[-1, 12, 36, 100], labels=["0-12m", "13-36m", "37+m"])
    print("By Tenure Bucket:")
    for b, grp in df.groupby(buckets, observed=False):
        rate = (grp["Churn"] == "Yes").mean() * 100
        print(f"  {str(b):15s}: {len(grp):4d} rows, {rate:5.1f}% churn")
    return df


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    generate_dataset(root / "data" / "customer_churn.csv")
