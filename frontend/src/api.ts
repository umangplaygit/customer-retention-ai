import type {
  AnalyticsSummary,
  BatchResponse,
  CustomerProfilePayload,
  HealthResponse,
  PredictionResponse,
} from "./types";

const rawBase = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
const API_BASE = `${rawBase}/api/v1`;

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error(`Health check failed (HTTP ${res.status})`);
  return res.json();
}

export async function fetchAnalyticsSummary(): Promise<AnalyticsSummary> {
  const res = await fetch(`${API_BASE}/analytics/summary`);
  if (!res.ok) throw new Error(`Failed to load analytics summary (HTTP ${res.status})`);
  return res.json();
}

export async function predictCustomerRisk(
  payload: CustomerProfilePayload
): Promise<PredictionResponse> {
  const res = await fetch(`${API_BASE}/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    const details = Array.isArray(data?.details)
      ? data.details.map((d: { field: string; message: string }) => `${d.field}: ${d.message}`).join(" ")
      : data?.error || `Prediction request failed (HTTP ${res.status})`;
    throw new Error(details);
  }
  return data;
}

export async function scoreBatchCsv(file: File): Promise<BatchResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE}/predict/batch`, {
    method: "POST",
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) {
    const details = Array.isArray(data?.details)
      ? data.details.map((d: { field: string; message: string }) => d.message).join(" ")
      : data?.error || `Batch scoring failed (HTTP ${res.status})`;
    throw new Error(details);
  }
  return data;
}

export async function fetchSampleCsvFile(rows?: number): Promise<File> {
  const query = rows ? `?rows=${rows}` : "";
  const res = await fetch(`${API_BASE}/dataset/sample${query}`);
  if (!res.ok) throw new Error(`Unable to fetch sample dataset (HTTP ${res.status})`);
  const text = await res.text();
  const filename = rows ? `customer_churn_sample_${rows}.csv` : "customer_churn.csv";
  return new File([text], filename, { type: "text/csv" });
}
