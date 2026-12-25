import React, { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { fetchAnalyticsSummary, fetchHealth } from "./api";
import { BatchUploader } from "./components/BatchUploader";
import { OverviewDashboard } from "./components/OverviewDashboard";
import { PredictForm } from "./components/PredictForm";
import type { AnalyticsSummary, BatchScoredRow, CustomerProfilePayload, HealthResponse } from "./types";

type TabId = "overview" | "predict" | "batch";

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Executive Overview", icon: BarChart3 },
  { id: "predict", label: "Predict Churn Risk", icon: Sparkles },
  { id: "batch", label: "Batch CSV Profiler", icon: FileSpreadsheet },
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [slowWakeup, setSlowWakeup] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<{ id: string; payload: CustomerProfilePayload } | null>(null);

  const handleInspectInPredictor = (row: BatchScoredRow) => {
    setSelectedProfile({
      id: row.customerID,
      payload: {
        gender: "Female",
        SeniorCitizen: 0,
        Partner: "No",
        Dependents: "No",
        tenure: row.tenure,
        PhoneService: "Yes",
        MultipleLines: "No",
        InternetService: row.TechSupport === "No internet service" ? "No" : "Fiber optic",
        OnlineSecurity: row.TechSupport === "No internet service" ? "No internet service" : "No",
        OnlineBackup: row.TechSupport === "No internet service" ? "No internet service" : "No",
        DeviceProtection: row.TechSupport === "No internet service" ? "No internet service" : "No",
        TechSupport: row.TechSupport as CustomerProfilePayload["TechSupport"],
        StreamingTV: row.TechSupport === "No internet service" ? "No internet service" : "No",
        StreamingMovies: row.TechSupport === "No internet service" ? "No internet service" : "No",
        Contract: row.Contract as CustomerProfilePayload["Contract"],
        PaperlessBilling: "Yes",
        PaymentMethod: row.PaymentMethod as CustomerProfilePayload["PaymentMethod"],
        MonthlyCharges: row.MonthlyCharges,
        TotalCharges: row.TotalCharges,
      },
    });
    setActiveTab("predict");
  };

  useEffect(() => {
    let mounted = true;
    const wakeupTimer = window.setTimeout(() => {
      if (mounted) setSlowWakeup(true);
    }, 3500);
    async function load() {
      try {
        const [h, s] = await Promise.all([fetchHealth(), fetchAnalyticsSummary()]);
        if (mounted) {
          setHealth(h);
          setSummary(s);
          setLoadError(null);
        }
      } catch (err) {
        if (mounted) setLoadError((err as Error).message);
      } finally {
        window.clearTimeout(wakeupTimer);
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
      window.clearTimeout(wakeupTimer);
    };
  }, []);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveTab(TABS[0].id);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveTab(TABS[TABS.length - 1].id);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FA]">
      {/* Brand Header */}
      <header className="bg-[#0F2942] text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/20 ring-1 ring-teal-400/40">
              <Activity className="h-5 w-5 text-teal-300" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">
                CustomerTech India — Retention Intelligence
              </h1>
              <p className="text-xs text-slate-300">
                AI-Powered Churn Prediction &amp; Action Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {health?.model_loaded ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 px-3 py-1.5 text-xs font-semibold text-teal-200 ring-1 ring-teal-400/30">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ML Model {health.version} Ready
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 ring-1 ring-rose-400/30">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                API Connecting...
              </span>
            )}
          </div>
        </div>

        {/* Navigation Tablist */}
        <div className="border-t border-white/10 bg-[#0c2238]">
          <div
            role="tablist"
            aria-label="Platform views"
            onKeyDown={handleTabKeyDown}
            className="mx-auto flex max-w-7xl overflow-x-auto px-4 sm:px-6 lg:px-8"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  className={`platform-tab flex shrink-0 items-center gap-2 px-5 py-3.5 text-sm font-semibold transition cursor-pointer ${
                    selected ? "text-white" : "text-slate-300 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-center text-slate-500">
            <Loader2 className="h-8 w-8 animate-spin text-[#0F2942]" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium">Loading analytics &amp; verifying ML service...</p>
            {slowWakeup && (
              <p className="mt-1.5 max-w-md text-xs text-slate-500">
                Waking up the cloud ML service — free-tier instances can take 30–60 seconds on the first request.
              </p>
            )}
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
            <h2 className="text-base font-bold">Unable to connect to Backend API</h2>
            <p className="mt-1 text-sm">{loadError}</p>
            <p className="mt-2 text-xs text-rose-700">
              Ensure the Node.js Express backend is running on <code>http://localhost:4000</code>.
            </p>
          </div>
        ) : (
          <>
            <div
              role="tabpanel"
              aria-labelledby="tab-overview"
              hidden={activeTab !== "overview"}
            >
              {summary && <OverviewDashboard data={summary} />}
            </div>

            <div
              role="tabpanel"
              aria-labelledby="tab-predict"
              hidden={activeTab !== "predict"}
            >
              <PredictForm initialProfile={selectedProfile} />
            </div>

            <div
              role="tabpanel"
              aria-labelledby="tab-batch"
              hidden={activeTab !== "batch"}
            >
              <BatchUploader onInspectInPredictor={handleInspectInPredictor} />
            </div>
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>CustomerTech India · Churn Intelligence &amp; Retention Platform</span>
          <span>Stack: React + Vite + TypeScript + Tailwind + Recharts · Node.js Express · Python scikit-learn</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
