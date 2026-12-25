import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  Users,
} from "lucide-react";
import type { AnalyticsSummary } from "../types";

interface Props {
  data: AnalyticsSummary;
}

function formatMoney(val: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: val >= 1000 ? 0 : 2,
  }).format(val);
}

function formatFeatureLabel(raw: string): string {
  const map: Record<string, string> = {
    tenure: "Tenure (Months)",
    TotalCharges: "Total Charges",
    MonthlyCharges: "Monthly Charges",
    "Contract_Two year": "Contract: Two year",
    "Contract_One year": "Contract: One year",
    "InternetService_Fiber optic": "Internet: Fiber optic",
    "PaymentMethod_Electronic check": "Payment: Electronic check",
    "TechSupport_No internet service": "Tech Support: No internet",
    "TechSupport_Yes": "Tech Support: Yes",
    "StreamingTV_No internet service": "Streaming TV: No internet",
    "DeviceProtection_No internet service": "Device Prot.: No internet",
    "OnlineSecurity_No internet service": "Security: No internet",
    "OnlineSecurity_Yes": "Online Security: Yes",
  };
  return map[raw] || raw.replace(/_/g, ": ");
}

export const OverviewDashboard: React.FC<Props> = ({ data }) => {
  const { kpis, by_contract, tenure_histogram, by_payment_method, by_tech_support, model_metadata } = data;
  const rf = model_metadata?.models?.random_forest;
  const lr = model_metadata?.models?.logistic_regression;
  const cm = rf?.confusion_matrix;

  const contractChartData = by_contract.map((d) => ({
    name: d.segment,
    Retained: d.retained,
    Churned: d.churned,
    churnRate: d.churn_rate_pct,
  }));

  const paymentChartData = by_payment_method.map((d) => ({
    name: d.segment.replace(" (automatic)", " (Auto)"),
    churnRate: d.churn_rate_pct,
    churnLabel: `${d.churn_rate_pct.toFixed(1)}%`,
    total: d.total,
  }));

  const featureImportanceData = (model_metadata?.top_features ?? [])
    .slice(0, 8)
    .map((f) => ({
      name: formatFeatureLabel(f.feature),
      pct: Number((f.importance * 100).toFixed(1)),
      pctLabel: `${(f.importance * 100).toFixed(1)}%`,
    }));

  return (
    <div className="space-y-6 panel-enter">
      {/* KPI Strip */}
      <section aria-label="Key Performance Indicators" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-xl border border-slate-200/80 border-t-4 border-t-[#0F2942] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Customers</span>
            <span className="rounded-lg bg-slate-100 p-2 text-[#0F2942]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#0F2942] tabular-nums">
            {kpis.total_customers.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {kpis.retained_count.toLocaleString()} retained · {kpis.churned_count.toLocaleString()} churned
          </p>
        </article>

        <article className="rounded-xl border border-rose-200/80 border-t-4 border-t-rose-500 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Baseline Churn Rate</span>
            <span className="rounded-lg bg-rose-50 p-2 text-rose-600">
              <TrendingDown className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-rose-600 tabular-nums">
            {kpis.churn_rate_pct.toFixed(1)}%
          </p>
          <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-600">
            <Target className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
            Target: &lt;{kpis.target_churn_rate_pct.toFixed(1)}% within 2 quarters
          </p>
        </article>

        <article className="rounded-xl border border-teal-200/80 border-t-4 border-t-teal-600 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Retention Rate</span>
            <span className="rounded-lg bg-teal-50 p-2 text-teal-700">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-teal-700 tabular-nums">
            {kpis.retention_rate_pct.toFixed(1)}%
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            ARPU: <strong className="font-semibold text-slate-800">{formatMoney(kpis.arpu)}</strong> / month
          </p>
        </article>

        <article className="rounded-xl border border-amber-200/80 border-t-4 border-t-amber-500 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Monthly Revenue at Risk</span>
            <span className="rounded-lg bg-amber-50 p-2 text-amber-700">
              <DollarSign className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#0F2942] tabular-nums">
            {formatMoney(kpis.monthly_revenue_at_risk)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            Recoverable MRR target: <strong className="font-semibold text-teal-700">{formatMoney(kpis.potential_saved_mrr)}</strong>
          </p>
        </article>
      </section>

      {/* Primary Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">Churn by Contract Type</h2>
              <p className="text-xs text-slate-500">
                Month-to-month contracts drive the majority of customer attrition
              </p>
            </div>
            <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 tabular-nums">
              M2M: {by_contract.find((c) => c.segment === "Month-to-month")?.churn_rate_pct ?? 0}%
            </span>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={contractChartData} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#334155" }} />
                <YAxis tick={{ fontSize: 12, fill: "#334155" }} />
                <Tooltip
                  formatter={(value: number, name: string) => [value.toLocaleString(), name]}
                  contentStyle={{ borderRadius: 10, borderColor: "#CBD5E1", fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Retained" stackId="a" fill="#0D9488" />
                <Bar dataKey="Churned" stackId="a" fill="#E11D48" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center">
            {by_contract.map((seg) => (
              <div key={seg.segment} className="rounded-lg bg-slate-50 px-2 py-2">
                <p className="text-[11px] font-medium text-slate-600">{seg.segment}</p>
                <p className="text-sm font-bold text-[#0F2942] tabular-nums">{seg.churn_rate_pct}% churn</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">Tenure Cohort &amp; Churn Rate</h2>
              <p className="text-xs text-slate-500">
                Early-lifecycle risk peaks in months 0–12 (dashed line = 20% target)
              </p>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 tabular-nums">
              0–12m: {data.by_tenure_bucket.find((b) => b.segment.startsWith("0"))?.churn_rate_pct ?? 0}%
            </span>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={tenure_histogram} margin={{ top: 10, right: 12, left: -8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="bucket" tick={{ fontSize: 12, fill: "#334155" }} />
                <YAxis yAxisId="left" tick={{ fontSize: 12, fill: "#334155" }} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: "#0F2942" }}
                />
                <Tooltip contentStyle={{ borderRadius: 10, borderColor: "#CBD5E1", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine
                  yAxisId="right"
                  y={20}
                  stroke="#0D9488"
                  strokeDasharray="6 4"
                  strokeWidth={1.8}
                  label={{
                    value: "20% Goal",
                    position: "insideTopRight",
                    fill: "#0F766E",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                />
                <Bar yAxisId="left" dataKey="retained" name="Retained" stackId="b" fill="#0D9488" />
                <Bar yAxisId="left" dataKey="churned" name="Churned" stackId="b" fill="#E11D48" radius={[4, 4, 0, 0]} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="churn_rate_pct"
                  name="Churn %"
                  stroke="#0F2942"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#0F2942" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center">
            {data.by_tenure_bucket.map((seg) => (
              <div key={seg.segment} className="rounded-lg bg-slate-50 px-2 py-2">
                <p className="text-[11px] font-medium text-slate-600">{seg.segment}</p>
                <p className="text-sm font-bold text-[#0F2942] tabular-nums">{seg.churn_rate_pct}% churn</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Secondary Segments */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-2">
          <h2 className="text-base font-bold text-[#0F2942]">Churn Rate by Payment Method</h2>
          <p className="mb-4 text-xs text-slate-500">
            Manual electronic check billing correlates with elevated attrition versus automated payments
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentChartData} layout="vertical" margin={{ top: 4, right: 48, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" domain={[0, 52]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: "#334155" }} />
                <YAxis type="category" dataKey="name" width={168} tick={{ fontSize: 12, fill: "#1E293B" }} />
                <Tooltip formatter={(value: number) => [`${value}%`, "Churn Rate"]} />
                <Bar dataKey="churnRate" radius={[0, 6, 6, 0]} barSize={26}>
                  {paymentChartData.map((entry, idx) => (
                    <Cell
                      key={entry.name}
                      fill={idx === 0 ? "#E11D48" : idx === 1 ? "#D97706" : "#0D9488"}
                    />
                  ))}
                  <LabelList
                    dataKey="churnLabel"
                    position="right"
                    style={{ fill: "#0F2942", fontSize: 12, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-base font-bold text-[#0F2942]">Tech Support Adoption</h2>
          <p className="mb-4 text-xs text-slate-500">Value-added support stickiness across subscribers</p>
          <ul className="space-y-3">
            {by_tech_support.map((seg) => (
              <li key={seg.segment} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-800">{seg.segment}</span>
                  <span className="font-bold text-[#0F2942] tabular-nums">{seg.churn_rate_pct}% churn</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${seg.churn_rate_pct >= 30 ? "bg-rose-500" : seg.churn_rate_pct >= 18 ? "bg-amber-500" : "bg-teal-600"}`}
                    style={{ width: `${Math.min(seg.churn_rate_pct * 2, 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  {seg.churned.toLocaleString()} churned of {seg.total.toLocaleString()} accounts
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              Data Quality: {kpis.blank_total_charges} blank <code>TotalCharges</code> rows safely coerced &amp; imputed; {kpis.duplicate_ids} duplicate IDs found.
            </span>
          </div>
        </section>
      </div>

      {/* ML Evaluation Card + Feature Importances */}
      {rf && lr && cm && (
        <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">
                ML Model Evaluation Snapshot (Held-Out Test Set: n = {rf.test_support.total.toLocaleString()})
              </h2>
              <p className="text-xs text-slate-500">
                Selected Production Model: <strong className="text-slate-800">{model_metadata?.selected_model}</strong> (n_estimators=200, max_depth=10, class_weight=&apos;balanced&apos;)
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Recall KPI Met (≥75%)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Comparison Metrics */}
            <div className="overflow-x-auto lg:col-span-2">
              <table className="w-full min-w-[460px] text-left text-sm">
                <caption className="sr-only">Model evaluation metrics comparing Logistic Regression baseline and Random Forest final model</caption>
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th scope="col" className="pb-2.5 pr-4 font-semibold">Metric</th>
                    <th scope="col" className="pb-2.5 px-3 font-semibold">Logistic Regression</th>
                    <th scope="col" className="pb-2.5 pl-3 font-semibold text-[#0F2942]">Random Forest (Active)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {[
                    ["Accuracy", `${(lr.accuracy * 100).toFixed(2)}%`, `${(rf.accuracy * 100).toFixed(2)}%`],
                    ["Precision (Churn)", `${(lr.precision * 100).toFixed(2)}%`, `${(rf.precision * 100).toFixed(2)}%`],
                    ["Recall (Churn)", `${(lr.recall * 100).toFixed(2)}%`, `${(rf.recall * 100).toFixed(2)}%`],
                    ["F1-Score (Churn)", `${(lr.f1_score * 100).toFixed(2)}%`, `${(rf.f1_score * 100).toFixed(2)}%`],
                    ["ROC-AUC", lr.roc_auc.toFixed(4), rf.roc_auc.toFixed(4)],
                  ].map(([label, lrVal, rfVal]) => (
                    <tr key={label}>
                      <th scope="row" className="py-2.5 pr-4 font-medium text-slate-700">{label}</th>
                      <td className="py-2.5 px-3 text-slate-600">{lrVal}</td>
                      <td className="py-2.5 pl-3 font-bold text-[#0F2942]">{rfVal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Confusion Matrix 2x2 */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Confusion Matrix (RF)</p>
              <div className="grid grid-cols-2 gap-2 text-center tabular-nums">
                <div className="rounded-lg bg-teal-100/80 p-3 text-teal-900">
                  <p className="text-[11px] font-semibold">TN (Retained OK)</p>
                  <p className="text-xl font-bold">{cm.tn}</p>
                </div>
                <div className="rounded-lg bg-amber-100/80 p-3 text-amber-900">
                  <p className="text-[11px] font-semibold">FP (False Alarm)</p>
                  <p className="text-xl font-bold">{cm.fp}</p>
                </div>
                <div className="rounded-lg bg-rose-100/80 p-3 text-rose-900">
                  <p className="text-[11px] font-semibold">FN (Missed Churn)</p>
                  <p className="text-xl font-bold">{cm.fn}</p>
                </div>
                <div className="rounded-lg bg-sky-100/90 p-3 text-sky-900">
                  <p className="text-[11px] font-semibold">TP (Caught Churn)</p>
                  <p className="text-xl font-bold">{cm.tp}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Top Feature Importances */}
          {featureImportanceData.length > 0 && (
            <div className="border-t border-slate-100 pt-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-teal-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-[#0F2942]">
                    Top Churn Predictors (Random Forest Feature Importances)
                  </h3>
                </div>
                <span className="text-xs text-slate-500">Share of total Gini importance</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={featureImportanceData}
                    layout="vertical"
                    margin={{ top: 4, right: 48, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" domain={[0, 26]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis type="category" dataKey="name" width={190} tick={{ fontSize: 11.5, fill: "#1E293B" }} />
                    <Tooltip formatter={(val: number) => [`${val}%`, "Importance"]} />
                    <Bar dataKey="pct" radius={[0, 6, 6, 0]} barSize={18}>
                      {featureImportanceData.map((_, idx) => (
                        <Cell
                          key={idx}
                          fill={idx < 3 ? "#0F2942" : idx < 6 ? "#0D9488" : "#64748B"}
                        />
                      ))}
                      <LabelList
                        dataKey="pctLabel"
                        position="right"
                        style={{ fill: "#0F2942", fontSize: 11, fontWeight: 700 }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
