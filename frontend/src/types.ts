export interface HealthResponse {
  status: string;
  model_loaded: boolean;
  worker_ready: boolean;
  version: string;
  uptime_seconds: number;
}

export interface SegmentMetric {
  segment: string;
  total: number;
  retained: number;
  churned: number;
  churn_rate_pct: number;
}

export interface ModelMetrics {
  name: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  roc_auc: number;
  confusion_matrix: { tn: number; fp: number; fn: number; tp: number };
  test_support: { total: number; retained: number; churned: number };
}

export interface AnalyticsSummary {
  kpis: {
    total_customers: number;
    churned_count: number;
    retained_count: number;
    churn_rate_pct: number;
    retention_rate_pct: number;
    arpu: number;
    monthly_revenue_at_risk: number;
    target_churn_rate_pct: number;
    potential_saved_mrr: number;
    missing_values: number;
    blank_total_charges: number;
    duplicate_ids: number;
  };
  by_contract: SegmentMetric[];
  by_tenure_bucket: SegmentMetric[];
  tenure_histogram: Array<{
    bucket: string;
    retained: number;
    churned: number;
    churn_rate_pct: number;
  }>;
  by_payment_method: SegmentMetric[];
  by_tech_support: SegmentMetric[];
  model_metadata: {
    model_version: string;
    selected_model: string;
    trained_at: string;
    dataset: {
      rows: number;
      train_rows: number;
      test_rows: number;
      blank_total_charges_coerced: number;
    };
    models: {
      logistic_regression: ModelMetrics;
      random_forest: ModelMetrics;
    };
    top_features: Array<{ feature: string; importance: number }>;
  } | null;
}

export interface RiskDriver {
  factor: string;
  impact: "high" | "medium" | "protective";
  detail: string;
}

export interface PredictionResponse {
  churn_probability: number;
  churn_probability_pct: number;
  churn_prediction: "Churned" | "Retained";
  risk_tier: "Low" | "Medium" | "High";
  risk_label: string;
  recommended_action: string;
  risk_drivers: RiskDriver[];
  model_version: string;
  latency_ms: number;
  api_latency_ms?: number;
}

export interface CustomerProfilePayload {
  gender: "Male" | "Female";
  SeniorCitizen: number;
  Partner: "Yes" | "No";
  Dependents: "Yes" | "No";
  tenure: number;
  PhoneService: "Yes" | "No";
  MultipleLines: "Yes" | "No" | "No phone service";
  InternetService: "DSL" | "Fiber optic" | "No";
  OnlineSecurity: "Yes" | "No" | "No internet service";
  OnlineBackup: "Yes" | "No" | "No internet service";
  DeviceProtection: "Yes" | "No" | "No internet service";
  TechSupport: "Yes" | "No" | "No internet service";
  StreamingTV: "Yes" | "No" | "No internet service";
  StreamingMovies: "Yes" | "No" | "No internet service";
  Contract: "Month-to-month" | "One year" | "Two year";
  PaperlessBilling: "Yes" | "No";
  PaymentMethod:
    | "Electronic check"
    | "Mailed check"
    | "Bank transfer (automatic)"
    | "Credit card (automatic)";
  MonthlyCharges: number;
  TotalCharges?: number | string;
}

export interface BatchScoredRow {
  customerID: string;
  Contract: string;
  tenure: number;
  MonthlyCharges: number;
  TotalCharges: number;
  PaymentMethod: string;
  TechSupport: string;
  churn_probability: number;
  churn_probability_pct: number;
  churn_prediction: string;
  risk_tier: "Low" | "Medium" | "High";
  risk_label: string;
  recommended_action: string;
}

export interface BatchResponse {
  summary: {
    row_count: number;
    duplicate_ids: number;
    missing_values: number;
    blank_total_charges_cleaned: number;
    avg_monthly_charges: number;
    high_risk_mrr: number;
    churn_distribution: {
      churned: number;
      retained: number;
      churn_rate_pct: number;
    } | null;
    risk_tiers: { High: number; Medium: number; Low: number };
    latency_ms: number;
  };
  scored_rows: BatchScoredRow[];
  total_scored_rows: number;
  csv_export: string;
}
