import fs from "fs";
import { parse } from "csv-parse/sync";
import { CONFIG } from "./config";

interface CsvRow {
  customerID?: string;
  Contract?: string;
  tenure?: string;
  MonthlyCharges?: string;
  TotalCharges?: string;
  PaymentMethod?: string;
  TechSupport?: string;
  InternetService?: string;
  OnlineSecurity?: string;
  Churn?: string;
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
  by_contract: Array<{
    segment: string;
    total: number;
    retained: number;
    churned: number;
    churn_rate_pct: number;
  }>;
  by_tenure_bucket: Array<{
    segment: string;
    total: number;
    retained: number;
    churned: number;
    churn_rate_pct: number;
  }>;
  tenure_histogram: Array<{
    bucket: string;
    retained: number;
    churned: number;
    churn_rate_pct: number;
  }>;
  by_payment_method: Array<{
    segment: string;
    total: number;
    retained: number;
    churned: number;
    churn_rate_pct: number;
  }>;
  by_tech_support: Array<{
    segment: string;
    total: number;
    retained: number;
    churned: number;
    churn_rate_pct: number;
  }>;
  model_metadata: Record<string, unknown> | null;
}

function summarizeGroup(
  rows: CsvRow[],
  keyFn: (row: CsvRow) => string,
  orderedKeys?: string[]
) {
  const map = new Map<string, { total: number; retained: number; churned: number }>();
  if (orderedKeys) {
    for (const k of orderedKeys) map.set(k, { total: 0, retained: 0, churned: 0 });
  }
  for (const row of rows) {
    const key = keyFn(row);
    const entry = map.get(key) || { total: 0, retained: 0, churned: 0 };
    entry.total += 1;
    const isChurn = String(row.Churn || "").trim().toLowerCase() === "yes";
    if (isChurn) entry.churned += 1;
    else entry.retained += 1;
    map.set(key, entry);
  }
  return Array.from(map.entries()).map(([segment, counts]) => ({
    segment,
    total: counts.total,
    retained: counts.retained,
    churned: counts.churned,
    churn_rate_pct: counts.total > 0 ? Number(((counts.churned / counts.total) * 100).toFixed(1)) : 0,
  }));
}

let cachedSummary: { mtimeMs: number; data: AnalyticsSummary } | null = null;

export function getAnalyticsSummary(): AnalyticsSummary {
  const stat = fs.statSync(CONFIG.DATA_PATH);
  if (cachedSummary && cachedSummary.mtimeMs === stat.mtimeMs) {
    return cachedSummary.data;
  }

  const content = fs.readFileSync(CONFIG.DATA_PATH, "utf-8");
  const rawRows = parse(content, {
    columns: true,
    skip_empty_lines: true,
    relax_quotes: true,
  }) as CsvRow[];

  const seenIds = new Set<string>();
  let duplicateIds = 0;
  let blankTotalCharges = 0;
  let missingValues = 0;

  const rows: CsvRow[] = [];
  for (const r of rawRows) {
    if (r.customerID) {
      if (seenIds.has(r.customerID)) {
        duplicateIds += 1;
        continue;
      }
      seenIds.add(r.customerID);
    }
    for (const val of Object.values(r)) {
      if (val === undefined || val === null || String(val).trim() === "") {
        missingValues += 1;
      }
    }
    if (r.TotalCharges !== undefined && String(r.TotalCharges).trim() === "") {
      blankTotalCharges += 1;
    }
    rows.push(r);
  }

  const totalCustomers = rows.length;
  let churnedCount = 0;
  let totalMonthly = 0;
  let monthlyAtRisk = 0;

  for (const r of rows) {
    const mc = Number(r.MonthlyCharges || 0);
    const validMc = Number.isFinite(mc) ? mc : 0;
    totalMonthly += validMc;
    const isChurn = String(r.Churn || "").trim().toLowerCase() === "yes";
    if (isChurn) {
      churnedCount += 1;
      monthlyAtRisk += validMc;
    }
  }

  const retainedCount = totalCustomers - churnedCount;
  const churnRatePct = totalCustomers > 0 ? Number(((churnedCount / totalCustomers) * 100).toFixed(2)) : 0;
  const retentionRatePct = Number((100 - churnRatePct).toFixed(2));
  const arpu = totalCustomers > 0 ? Number((totalMonthly / totalCustomers).toFixed(2)) : 0;
  const targetChurnRatePct = 20.0;
  const preventableChurners = Math.max(0, Math.round(totalCustomers * ((churnRatePct - targetChurnRatePct) / 100)));
  const potentialSavedMrr = Number((preventableChurners * arpu).toFixed(2));

  const tenureHistBuckets = [
    { label: "0–6m", min: 0, max: 6 },
    { label: "7–12m", min: 7, max: 12 },
    { label: "13–24m", min: 13, max: 24 },
    { label: "25–36m", min: 25, max: 36 },
    { label: "37–48m", min: 37, max: 48 },
    { label: "49–60m", min: 49, max: 60 },
    { label: "61–72m", min: 61, max: 120 },
  ];

  const tenureHistogram = tenureHistBuckets.map((b) => {
    const matching = rows.filter((r) => {
      const t = Number(r.tenure || 0);
      return t >= b.min && t <= b.max;
    });
    const ch = matching.filter((r) => String(r.Churn || "").trim().toLowerCase() === "yes").length;
    const ret = matching.length - ch;
    return {
      bucket: b.label,
      retained: ret,
      churned: ch,
      churn_rate_pct: matching.length > 0 ? Number(((ch / matching.length) * 100).toFixed(1)) : 0,
    };
  });

  let modelMetadata: Record<string, unknown> | null = null;
  if (fs.existsSync(CONFIG.METADATA_PATH)) {
    try {
      modelMetadata = JSON.parse(fs.readFileSync(CONFIG.METADATA_PATH, "utf-8"));
    } catch {
      modelMetadata = null;
    }
  }

  const data: AnalyticsSummary = {
    kpis: {
      total_customers: totalCustomers,
      churned_count: churnedCount,
      retained_count: retainedCount,
      churn_rate_pct: churnRatePct,
      retention_rate_pct: retentionRatePct,
      arpu,
      monthly_revenue_at_risk: Number(monthlyAtRisk.toFixed(2)),
      target_churn_rate_pct: targetChurnRatePct,
      potential_saved_mrr: potentialSavedMrr,
      missing_values: missingValues,
      blank_total_charges: blankTotalCharges,
      duplicate_ids: duplicateIds,
    },
    by_contract: summarizeGroup(
      rows,
      (r) => String(r.Contract || "Unknown"),
      ["Month-to-month", "One year", "Two year"]
    ),
    by_tenure_bucket: summarizeGroup(
      rows,
      (r) => {
        const t = Number(r.tenure || 0);
        if (t <= 12) return "0–12 months";
        if (t <= 36) return "13–36 months";
        return "37+ months";
      },
      ["0–12 months", "13–36 months", "37+ months"]
    ),
    tenure_histogram: tenureHistogram,
    by_payment_method: summarizeGroup(rows, (r) => String(r.PaymentMethod || "Unknown")).sort(
      (a, b) => b.churn_rate_pct - a.churn_rate_pct
    ),
    by_tech_support: summarizeGroup(rows, (r) => String(r.TechSupport || "Unknown")),
    model_metadata: modelMetadata,
  };

  cachedSummary = { mtimeMs: stat.mtimeMs, data };
  return data;
}
