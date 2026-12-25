import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Sparkles,
  Wand2,
} from "lucide-react";
import { predictCustomerRisk } from "../api";
import type { CustomerProfilePayload, PredictionResponse } from "../types";

const HIGH_RISK_PRESET: CustomerProfilePayload = {
  gender: "Female",
  SeniorCitizen: 0,
  Partner: "No",
  Dependents: "No",
  tenure: 2,
  PhoneService: "Yes",
  MultipleLines: "No",
  InternetService: "Fiber optic",
  OnlineSecurity: "No",
  OnlineBackup: "No",
  DeviceProtection: "No",
  TechSupport: "No",
  StreamingTV: "Yes",
  StreamingMovies: "No",
  Contract: "Month-to-month",
  PaperlessBilling: "Yes",
  PaymentMethod: "Electronic check",
  MonthlyCharges: 85,
  TotalCharges: 170,
};

const LOW_RISK_PRESET: CustomerProfilePayload = {
  gender: "Male",
  SeniorCitizen: 0,
  Partner: "Yes",
  Dependents: "Yes",
  tenure: 60,
  PhoneService: "Yes",
  MultipleLines: "Yes",
  InternetService: "DSL",
  OnlineSecurity: "Yes",
  OnlineBackup: "Yes",
  DeviceProtection: "Yes",
  TechSupport: "Yes",
  StreamingTV: "No",
  StreamingMovies: "No",
  Contract: "Two year",
  PaperlessBilling: "No",
  PaymentMethod: "Credit card (automatic)",
  MonthlyCharges: 45,
  TotalCharges: 2700,
};

const ProbabilityGauge: React.FC<{ pct: number; tier: "Low" | "Medium" | "High" }> = ({ pct, tier }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const strokeColor = tier === "High" ? "#E11D48" : tier === "Medium" ? "#D97706" : "#0D9488";
  const radius = 78;
  const circumference = Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 116" className="w-full max-w-[230px]" role="img" aria-label={`Churn probability ${clamped.toFixed(1)} percent, ${tier} risk`}>
        <path
          d="M 22 100 A 78 78 0 0 1 178 100"
          fill="none"
          stroke="#E2E8F0"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          d="M 22 100 A 78 78 0 0 1 178 100"
          fill="none"
          stroke={strokeColor}
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.55s ease" }}
        />
        <text x="100" y="84" textAnchor="middle" className="fill-[#0F2942] text-[28px] font-bold tabular-nums">
          {clamped.toFixed(1)}%
        </text>
        <text x="100" y="106" textAnchor="middle" className="fill-slate-500 text-[11px] font-medium uppercase tracking-wider">
          Churn Probability
        </text>
      </svg>
    </div>
  );
};

interface Props {
  initialProfile?: { id: string; payload: CustomerProfilePayload } | null;
}

export const PredictForm: React.FC<Props> = ({ initialProfile }) => {
  const [form, setForm] = useState<CustomerProfilePayload>(HIGH_RISK_PRESET);
  const [loadedCustomerId, setLoadedCustomerId] = useState<string | null>(null);
  const [totalChargesAuto, setTotalChargesAuto] = useState(true);
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [simResult, setSimResult] = useState<PredictionResponse | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!initialProfile) return;
    setForm(initialProfile.payload);
    setLoadedCustomerId(initialProfile.id);
    setTotalChargesAuto(false);
    setSimResult(null);
    setErrorMsg(null);
    // Automatically run live prediction when jumping from Batch table
    setLoading(true);
    predictCustomerRisk(initialProfile.payload)
      .then((pred) => setResult(pred))
      .catch((err) => setErrorMsg((err as Error).message))
      .finally(() => setLoading(false));
  }, [initialProfile]);

  const updateField = <K extends keyof CustomerProfilePayload>(
    key: K,
    value: CustomerProfilePayload[K]
  ) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (totalChargesAuto && (key === "tenure" || key === "MonthlyCharges")) {
        const t = Number(key === "tenure" ? value : next.tenure) || 0;
        const m = Number(key === "MonthlyCharges" ? value : next.MonthlyCharges) || 0;
        next.TotalCharges = Number((t * m).toFixed(2));
      }
      if (key === "InternetService" && value === "No") {
        next.OnlineSecurity = "No internet service";
        next.OnlineBackup = "No internet service";
        next.DeviceProtection = "No internet service";
        next.TechSupport = "No internet service";
        next.StreamingTV = "No internet service";
        next.StreamingMovies = "No internet service";
      } else if (key === "InternetService" && prev.InternetService === "No" && value !== "No") {
        next.OnlineSecurity = "No";
        next.OnlineBackup = "No";
        next.DeviceProtection = "No";
        next.TechSupport = "No";
        next.StreamingTV = "No";
        next.StreamingMovies = "No";
      }
      return next;
    });
    setSimResult(null);
    if (errorMsg) setErrorMsg(null);
  };

  const applyPreset = (preset: CustomerProfilePayload) => {
    setForm(preset);
    setLoadedCustomerId(null);
    setTotalChargesAuto(false);
    setErrorMsg(null);
    setResult(null);
    setSimResult(null);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setSimResult(null);

    if (form.MonthlyCharges <= 0) {
      setErrorMsg("MonthlyCharges must be greater than $0.00.");
      return;
    }
    if (form.tenure < 0 || form.tenure > 120) {
      setErrorMsg("Tenure must be between 0 and 120 months.");
      return;
    }

    setLoading(true);
    try {
      const pred = await predictCustomerRisk(form);
      setResult(pred);
    } catch (err) {
      setErrorMsg((err as Error).message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const runWhatIfSimulation = async () => {
    setSimLoading(true);
    setErrorMsg(null);
    try {
      // Simulate retention playbook: 1-year contract (15% discount), Tech Support, Online Security & Auto-Pay
      const simulatedMonthly = Number(Math.max(18.25, form.MonthlyCharges * 0.85).toFixed(2));
      const improvedPayload: CustomerProfilePayload = {
        ...form,
        Contract: form.Contract === "Month-to-month" ? "One year" : "Two year",
        PaymentMethod: "Credit card (automatic)",
        TechSupport: form.InternetService === "No" ? "No internet service" : "Yes",
        OnlineSecurity: form.InternetService === "No" ? "No internet service" : "Yes",
        MonthlyCharges: simulatedMonthly,
        PaperlessBilling: "No",
      };
      const sim = await predictCustomerRisk(improvedPayload);
      setSimResult(sim);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSimLoading(false);
    }
  };

  const tierStyles = result
    ? result.risk_tier === "High"
      ? { badge: "bg-rose-100 text-rose-800 border-rose-200", panel: "border-rose-200 bg-rose-50/50", icon: ShieldAlert }
      : result.risk_tier === "Medium"
      ? { badge: "bg-amber-100 text-amber-800 border-amber-200", panel: "border-amber-200 bg-amber-50/50", icon: AlertCircle }
      : { badge: "bg-teal-100 text-teal-800 border-teal-200", panel: "border-teal-200 bg-teal-50/50", icon: CheckCircle2 }
    : null;

  const riskDelta = result && simResult
    ? Number((simResult.churn_probability_pct - result.churn_probability_pct).toFixed(1))
    : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 panel-enter">
      {/* Form Column */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs lg:col-span-7">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="predict-form-heading" className="text-lg font-bold text-[#0F2942]">
              Individual Customer Risk Predictor
            </h2>
            <p className="text-xs text-slate-500">
              Submit attributes to invoke the live Random Forest pipeline (<code>POST /api/v1/predict</code>)
            </p>
            {loadedCustomerId && (
              <p className="mt-1 inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                Loaded from Batch Table: {loadedCustomerId}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyPreset(HIGH_RISK_PRESET)}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 cursor-pointer"
            >
              High-Risk Preset (TC-02)
            </button>
            <button
              type="button"
              onClick={() => applyPreset(LOW_RISK_PRESET)}
              className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 transition hover:bg-teal-100 cursor-pointer"
            >
              Low-Risk Preset (TC-03)
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} aria-labelledby="predict-form-heading" className="space-y-5" noValidate>
          <fieldset className="rounded-lg border border-slate-200 p-4">
            <legend className="px-2 text-xs font-bold uppercase tracking-wide text-[#0F2942]">
              Contract &amp; Billing Details
            </legend>
            <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="contract-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Contract Type <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <span className="mb-1 block text-xs text-slate-500">Commitment term</span>
                <select
                  id="contract-select"
                  name="Contract"
                  required
                  value={form.Contract}
                  onChange={(e) => updateField("Contract", e.target.value as CustomerProfilePayload["Contract"])}
                  className="validated-field min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="Month-to-month">Month-to-month</option>
                  <option value="One year">One year</option>
                  <option value="Two year">Two year</option>
                </select>
              </div>

              <div>
                <label htmlFor="payment-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Payment Method
                </label>
                <span className="mb-1 block text-xs text-slate-500">Billing channel</span>
                <select
                  id="payment-select"
                  name="PaymentMethod"
                  value={form.PaymentMethod}
                  onChange={(e) => updateField("PaymentMethod", e.target.value as CustomerProfilePayload["PaymentMethod"])}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="Electronic check">Electronic check</option>
                  <option value="Mailed check">Mailed check</option>
                  <option value="Bank transfer (automatic)">Bank transfer (automatic)</option>
                  <option value="Credit card (automatic)">Credit card (automatic)</option>
                </select>
              </div>

              <div>
                <label htmlFor="tenure-input" className="mb-1 block text-sm font-medium text-slate-700">
                  Tenure (Months) <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <span id="tenure-hint" className="mb-1 block text-xs text-slate-500">Range: 0 to 120 months</span>
                <input
                  id="tenure-input"
                  name="tenure"
                  type="number"
                  min={0}
                  max={120}
                  step={1}
                  required
                  aria-describedby="tenure-hint"
                  value={form.tenure}
                  onChange={(e) => updateField("tenure", Number(e.target.value))}
                  className="validated-field min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="monthly-input" className="mb-1 block text-sm font-medium text-slate-700">
                  Monthly Charges (USD) <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <span id="monthly-hint" className="mb-1 block text-xs text-slate-500">Must be positive (&gt; $0)</span>
                <input
                  id="monthly-input"
                  name="MonthlyCharges"
                  type="number"
                  min={0.01}
                  max={1000}
                  step={0.01}
                  required
                  aria-describedby="monthly-hint"
                  value={form.MonthlyCharges}
                  onChange={(e) => updateField("MonthlyCharges", Number(e.target.value))}
                  className="validated-field min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="total-input" className="mb-1 block text-sm font-medium text-slate-700">
                  Total Charges (USD)
                </label>
                <span className="mb-1 block text-xs text-slate-500">Cumulative spend (blank = auto)</span>
                <input
                  id="total-input"
                  name="TotalCharges"
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.TotalCharges ?? ""}
                  onChange={(e) => {
                    setTotalChargesAuto(false);
                    updateField("TotalCharges", e.target.value === "" ? "" : Number(e.target.value));
                  }}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="paperless-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Paperless Billing
                </label>
                <span className="mb-1 block text-xs text-slate-500">Digital e-invoice preference</span>
                <select
                  id="paperless-select"
                  name="PaperlessBilling"
                  value={form.PaperlessBilling}
                  onChange={(e) => updateField("PaperlessBilling", e.target.value as "Yes" | "No")}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </div>
            </div>
          </fieldset>

          <fieldset className="rounded-lg border border-slate-200 p-4">
            <legend className="px-2 text-xs font-bold uppercase tracking-wide text-[#0F2942]">
              Services &amp; Account Profile
            </legend>
            <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="internet-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Internet Service
                </label>
                <select
                  id="internet-select"
                  name="InternetService"
                  value={form.InternetService}
                  onChange={(e) => updateField("InternetService", e.target.value as CustomerProfilePayload["InternetService"])}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="Fiber optic">Fiber optic</option>
                  <option value="DSL">DSL</option>
                  <option value="No">No</option>
                </select>
              </div>

              <div>
                <label htmlFor="tech-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Tech Support
                </label>
                <select
                  id="tech-select"
                  name="TechSupport"
                  disabled={form.InternetService === "No"}
                  value={form.TechSupport}
                  onChange={(e) => updateField("TechSupport", e.target.value as CustomerProfilePayload["TechSupport"])}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-100"
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                  {form.InternetService === "No" && <option value="No internet service">No internet service</option>}
                </select>
              </div>

              <div>
                <label htmlFor="security-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Online Security
                </label>
                <select
                  id="security-select"
                  name="OnlineSecurity"
                  disabled={form.InternetService === "No"}
                  value={form.OnlineSecurity}
                  onChange={(e) => updateField("OnlineSecurity", e.target.value as CustomerProfilePayload["OnlineSecurity"])}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-100"
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                  {form.InternetService === "No" && <option value="No internet service">No internet service</option>}
                </select>
              </div>

              <div>
                <label htmlFor="senior-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Senior Citizen
                </label>
                <select
                  id="senior-select"
                  name="SeniorCitizen"
                  value={form.SeniorCitizen}
                  onChange={(e) => updateField("SeniorCitizen", Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value={0}>No</option>
                  <option value={1}>Yes</option>
                </select>
              </div>

              <div>
                <label htmlFor="partner-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Partner
                </label>
                <select
                  id="partner-select"
                  name="Partner"
                  value={form.Partner}
                  onChange={(e) => updateField("Partner", e.target.value as "Yes" | "No")}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>

              <div>
                <label htmlFor="dependents-select" className="mb-1 block text-sm font-medium text-slate-700">
                  Dependents
                </label>
                <select
                  id="dependents-select"
                  name="Dependents"
                  value={form.Dependents}
                  onChange={(e) => updateField("Dependents", e.target.value as "Yes" | "No")}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>
            </div>
          </fieldset>

          {errorMsg && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1a3f63] disabled:opacity-60 cursor-pointer"
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            {loading ? "Analyzing Customer Risk..." : "Analyze Churn Risk"}
          </button>
        </form>
      </div>

      {/* Results Column */}
      <div className="space-y-4 lg:col-span-5" aria-live="polite">
        <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold text-[#0F2942]">Risk Assessment Output</h3>
            {result && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 tabular-nums">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {result.api_latency_ms ?? result.latency_ms} ms
              </span>
            )}
          </div>

          {!result ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-14 text-center">
              <Sparkles className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-slate-700">Ready for Scoring</p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Choose a preset or enter customer attributes, then click <strong>Analyze Churn Risk</strong> to view probability, tier badge, and recommended retention action.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <ProbabilityGauge pct={result.churn_probability_pct} tier={result.risk_tier} />

              <div className="flex flex-wrap items-center justify-center gap-2">
                {tierStyles && (
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-sm font-bold ${tierStyles.badge}`}>
                    <tierStyles.icon className="h-4 w-4" aria-hidden="true" />
                    {result.risk_label}
                  </span>
                )}
                <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  Prediction: {result.churn_prediction}
                </span>
              </div>

              {tierStyles && (
                <div className={`rounded-xl border p-4 ${tierStyles.panel}`}>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Recommended Retention Action
                  </p>
                  <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-900">
                    {result.recommended_action}
                  </p>
                </div>
              )}

              {/* Interactive What-If Retention Simulator */}
              {result.risk_tier !== "Low" && (
                <div className="rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50/90 to-sky-50/70 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-teal-900">
                      <Wand2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      What-If Retention Simulator
                    </p>
                    <span className="rounded bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                      Live ML Re-Score
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-700">
                    Test impact of offering <strong>{form.Contract === "Month-to-month" ? "1-Year Plan" : "2-Year Plan"} (−15% off)</strong>, Tech Support, Online Security &amp; Auto-Pay.
                  </p>

                  {!simResult ? (
                    <button
                      type="button"
                      disabled={simLoading}
                      onClick={() => void runWhatIfSimulation()}
                      className="mt-3 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {simLoading ? "Simulating Offer Impact..." : "Simulate Retention Offer"}
                    </button>
                  ) : (
                    <div className="mt-3 rounded-lg border border-teal-200 bg-white p-3">
                      <div className="flex items-center justify-between gap-2 text-center">
                        <div className="flex-1">
                          <p className="text-[10px] font-semibold uppercase text-slate-500">Current Risk</p>
                          <p className="text-xl font-bold text-rose-600 tabular-nums">{result.churn_probability_pct.toFixed(1)}%</p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                        <div className="flex-1">
                          <p className="text-[10px] font-semibold uppercase text-slate-500">After Offer</p>
                          <p className="text-xl font-bold text-teal-700 tabular-nums">{simResult.churn_probability_pct.toFixed(1)}%</p>
                        </div>
                        <div className="rounded-lg bg-teal-100 px-2.5 py-1.5">
                          <p className="text-[10px] font-semibold uppercase text-teal-800">Impact</p>
                          <p className="text-sm font-bold text-teal-900 tabular-nums">
                            {riskDelta !== null && riskDelta <= 0 ? `${riskDelta.toFixed(1)} pp` : `+${riskDelta?.toFixed(1)} pp`}
                          </p>
                        </div>
                      </div>
                      <p className="mt-2 text-center text-[11px] font-medium text-slate-600">
                        New Tier: <strong className="text-teal-800">{simResult.risk_label}</strong> · Est. Annual Retained Revenue:{" "}
                        <strong className="text-[#0F2942] tabular-nums">
                          ${(Math.max(18.25, form.MonthlyCharges * 0.85) * 12).toFixed(0)}/yr
                        </strong>
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Primary Profile Drivers
                </h4>
                <ul className="space-y-2">
                  {result.risk_drivers.map((d) => (
                    <li key={d.factor} className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-800">{d.factor}</p>
                        <p className="text-slate-500">{d.detail}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 font-semibold uppercase ${
                          d.impact === "high"
                            ? "bg-rose-100 text-rose-700"
                            : d.impact === "medium"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-teal-100 text-teal-800"
                        }`}
                      >
                        {d.impact === "protective" ? "Protective" : d.impact}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Tier Legend */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            Risk Tier Thresholds (FR-04)
          </p>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-teal-50 p-2 text-teal-800">
              <p className="font-bold">Low</p>
              <p className="tabular-nums">&lt; 35%</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-2 text-amber-800">
              <p className="font-bold">Medium</p>
              <p className="tabular-nums">35% – 65%</p>
            </div>
            <div className="rounded-lg bg-rose-50 p-2 text-rose-800">
              <p className="font-bold">High</p>
              <p className="tabular-nums">&gt; 65%</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
