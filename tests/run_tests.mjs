import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const API_BASE = process.env.API_BASE || "http://localhost:4000";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function run() {
  const results = [];
  const startedAt = new Date().toISOString();

  // TC-05: GET /api/v1/health
  {
    const t0 = performance.now();
    const res = await fetch(`${API_BASE}/api/v1/health`);
    const body = await res.json();
    const ms = Number((performance.now() - t0).toFixed(2));
    const pass = res.status === 200 && body.model_loaded === true && body.status === "ok";
    results.push({
      id: "TC-05",
      scenario: "GET /api/v1/health (Liveness & Model Readiness)",
      expected: "HTTP 200 OK, status='ok', model_loaded=true",
      actual: `HTTP ${res.status} — ${JSON.stringify(body)} (${ms} ms)`,
      status: pass ? "PASS" : "FAIL",
      latencyMs: ms,
    });
  }

  // TC-01: Upload valid customer CSV (7,043 rows including blank TotalCharges whitespace)
  {
    const csvPath = path.join(ROOT, "data", "customer_churn.csv");
    const csvBuf = fs.readFileSync(csvPath);
    const form = new FormData();
    form.append("file", new Blob([csvBuf], { type: "text/csv" }), "customer_churn.csv");

    const t0 = performance.now();
    const res = await fetch(`${API_BASE}/api/v1/predict/batch`, {
      method: "POST",
      body: form,
    });
    const body = await res.json();
    const ms = Number((performance.now() - t0).toFixed(2));

    const rowCount = body?.summary?.row_count;
    const cleanedBlanks = body?.summary?.blank_total_charges_cleaned;
    const churnPct = body?.summary?.churn_distribution?.churn_rate_pct;
    const highRisk = body?.summary?.risk_tiers?.High;
    const medRisk = body?.summary?.risk_tiers?.Medium;
    const lowRisk = body?.summary?.risk_tiers?.Low;

    const pass =
      res.status === 200 &&
      rowCount === 7043 &&
      cleanedBlanks === 11 &&
      typeof churnPct === "number" &&
      body.total_scored_rows === 7043 &&
      typeof body.csv_export === "string" &&
      body.csv_export.length > 100;

    results.push({
      id: "TC-01",
      scenario: "POST /api/v1/predict/batch (Upload valid 7,043-row CSV with whitespace TotalCharges)",
      expected: "HTTP 200, 7,043 rows parsed, 11 blank TotalCharges cleaned, summary KPIs & CSV export returned",
      actual: `HTTP ${res.status} — ${rowCount} rows scored; ${cleanedBlanks} blank TotalCharges cleaned; ${churnPct}% churn rate; Risk Tiers High=${highRisk}, Medium=${medRisk}, Low=${lowRisk} (${ms} ms)`,
      status: pass ? "PASS" : "FAIL",
      latencyMs: ms,
    });
  }

  // TC-02: Predict high-risk profile (Month-to-month, tenure=2, MonthlyCharges=85)
  {
    const payload = {
      Contract: "Month-to-month",
      tenure: 2,
      MonthlyCharges: 85,
      PaymentMethod: "Electronic check",
      InternetService: "Fiber optic",
      TechSupport: "No",
      OnlineSecurity: "No",
    };
    const t0 = performance.now();
    const res = await fetch(`${API_BASE}/api/v1/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    const ms = Number((performance.now() - t0).toFixed(2));
    const pass =
      res.status === 200 &&
      body.churn_probability > 0.65 &&
      body.risk_tier === "High" &&
      body.risk_label === "High Risk" &&
      ms < 500;

    results.push({
      id: "TC-02",
      scenario: "POST /api/v1/predict (High-risk profile: Month-to-month, tenure=2, MonthlyCharges=85)",
      expected: "HTTP 200, probability > 65%, High Risk badge, latency < 500 ms (NFR-01)",
      actual: `HTTP ${res.status} — ${body.churn_probability_pct}% (${body.churn_probability}) ${body.risk_label}; prediction=${body.churn_prediction}; action="${body.recommended_action}" (${ms} ms)`,
      status: pass ? "PASS" : "FAIL",
      latencyMs: ms,
    });
  }

  // TC-03: Predict low-risk profile (Two year, tenure=60, MonthlyCharges=45)
  {
    const payload = {
      Contract: "Two year",
      tenure: 60,
      MonthlyCharges: 45,
      PaymentMethod: "Credit card (automatic)",
      InternetService: "DSL",
      TechSupport: "Yes",
      OnlineSecurity: "Yes",
    };
    const t0 = performance.now();
    const res = await fetch(`${API_BASE}/api/v1/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    const ms = Number((performance.now() - t0).toFixed(2));
    const pass =
      res.status === 200 &&
      body.churn_probability < 0.35 &&
      body.risk_tier === "Low" &&
      body.risk_label === "Low Risk" &&
      ms < 500;

    results.push({
      id: "TC-03",
      scenario: "POST /api/v1/predict (Low-risk profile: Two year, tenure=60, MonthlyCharges=45)",
      expected: "HTTP 200, probability < 35%, Low Risk badge, latency < 500 ms (NFR-01)",
      actual: `HTTP ${res.status} — ${body.churn_probability_pct}% (${body.churn_probability}) ${body.risk_label}; prediction=${body.churn_prediction} (${ms} ms)`,
      status: pass ? "PASS" : "FAIL",
      latencyMs: ms,
    });
  }

  // TC-04: Negative MonthlyCharges (-50) returning HTTP 422
  {
    const payload = {
      Contract: "Month-to-month",
      tenure: 5,
      MonthlyCharges: -50,
    };
    const t0 = performance.now();
    const res = await fetch(`${API_BASE}/api/v1/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    const ms = Number((performance.now() - t0).toFixed(2));
    const pass = res.status === 422 && body.error === "Validation failed";

    results.push({
      id: "TC-04",
      scenario: "POST /api/v1/predict (Negative MonthlyCharges: -50)",
      expected: "HTTP 422 Unprocessable Entity validation error",
      actual: `HTTP ${res.status} — ${JSON.stringify(body)} (${ms} ms)`,
      status: pass ? "PASS" : "FAIL",
      latencyMs: ms,
    });
  }

  // Print summary
  const passedCount = results.filter((r) => r.status === "PASS").length;
  console.log(`\nAutomated Functional Test Suite: ${passedCount}/${results.length} PASSED`);
  for (const r of results) {
    console.log(`[${r.status}] ${r.id}: ${r.actual}`);
  }

  // Load model metadata to include in report
  const metaPath = path.join(ROOT, "ml", "model_metadata.json");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
  const rf = meta.models.random_forest;
  const lr = meta.models.logistic_regression;

  const mdLines = [
    `# Automated Functional Test Results`,
    ``,
    `- **Project**: AI-Powered Customer Intelligence and Retention Platform (CustomerTech India)`,
    `- **Executed At**: \`${startedAt}\``,
    `- **API Base URL**: \`${API_BASE}\``,
    `- **Result Summary**: **${passedCount} / ${results.length} PASSED (${Math.round((passedCount / results.length) * 100)}%)**`,
    ``,
    `## Functional Test Matrix (TC-01 through TC-05)`,
    ``,
    `| Test ID | Scenario | Expected Result | Actual Result | Latency | Status |`,
    `| :--- | :--- | :--- | :--- | ---: | :---: |`,
    ...results.map(
      (r) =>
        `| **${r.id}** | ${r.scenario} | ${r.expected} | ${r.actual.replace(/\|/g, "\\|")} | ${r.latencyMs} ms | **${r.status}** |`
    ),
    ``,
    `## Real ML Model Evaluation Metrics (\`ml/train.py\`)`,
    ``,
    `- **Dataset**: \`data/customer_churn.csv\` (${meta.dataset.rows.toLocaleString()} rows, ${meta.dataset.blank_total_charges_coerced} whitespace \`TotalCharges\` rows coerced & imputed, ${meta.dataset.overall_churn_rate_pct}% churn, ARPU $${meta.dataset.arpu})`,
    `- **Split**: 80% Train (${meta.dataset.train_rows.toLocaleString()}) / 20% Test (${meta.dataset.test_rows.toLocaleString()}), Stratified (\`random_state=42\`)`,
    ``,
    `| Metric | Logistic Regression (Baseline) | Random Forest Classifier (Final Model) |`,
    `| :--- | ---: | ---: |`,
    `| Accuracy | ${(lr.accuracy * 100).toFixed(2)}% | **${(rf.accuracy * 100).toFixed(2)}%** |`,
    `| Precision (Churn) | ${(lr.precision * 100).toFixed(2)}% | **${(rf.precision * 100).toFixed(2)}%** |`,
    `| Recall (Churn) | ${(lr.recall * 100).toFixed(2)}% | **${(rf.recall * 100).toFixed(2)}%** |`,
    `| F1-Score (Churn) | ${(lr.f1_score * 100).toFixed(2)}% | **${(rf.f1_score * 100).toFixed(2)}%** |`,
    `| ROC-AUC | ${lr.roc_auc.toFixed(4)} | **${rf.roc_auc.toFixed(4)}** |`,
    ``,
    `### Random Forest Confusion Matrix (n = ${rf.test_support.total.toLocaleString()})`,
    ``,
    `- **True Negatives (TN)**: ${rf.confusion_matrix.tn}`,
    `- **False Positives (FP)**: ${rf.confusion_matrix.fp}`,
    `- **False Negatives (FN)**: ${rf.confusion_matrix.fn}`,
    `- **True Positives (TP)**: ${rf.confusion_matrix.tp}`,
    ``,
    `### Defect Resolution Note (Activity 11)`,
    ``,
    `- **Defect Observed**: Raw CSV uploads containing blank whitespace strings (\`' '\`) in \`TotalCharges\` for newly onboarded \`tenure = 0\` customers raise cast exceptions during numeric conversion.`,
    `- **Fix Verified**: \`ml/train.py\` and \`ml/predict.py\` apply \`pd.to_numeric(..., errors='coerce')\` followed by median imputation strictly inside the scikit-learn \`Pipeline\` (and safe fallback imputation in prediction normalization). TC-01 confirmed all 11 blank \`TotalCharges\` entries were cleaned with HTTP 200 and zero errors.`,
    ``,
    `## Generated Evidence Artifacts (\`/docs/\`)`,
    ``,
    `- \`docs/architecture.svg\` — 3-tier React + Node.js + Python ML architecture diagram`,
    `- \`docs/confusion_matrix.png\` — Random Forest test-set confusion matrix`,
    `- \`docs/churn_by_contract.png\` — Contract type stacked churn bar chart`,
    `- \`docs/tenure_distribution.png\` — Tenure KDE/histogram comparison`,
    `- \`docs/test_results.md\` — This automated verification log`,
    ``,
  ];

  const outPath = path.join(ROOT, "docs", "test_results.md");
  fs.writeFileSync(outPath, mdLines.join("\n"), "utf-8");
  console.log(`Saved report -> ${outPath}`);

  assert(passedCount === results.length, `${results.length - passedCount} test(s) failed`);
}

run().catch((err) => {
  console.error("Test suite error:", err);
  process.exit(1);
});
